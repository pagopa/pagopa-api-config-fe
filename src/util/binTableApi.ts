import axios from "axios";
import {IPublicClientApplication, AccountInfo} from "@azure/msal-browser";
import {loginRequest} from "../authConfig";
import {AddAnalysis} from "../../generated/api/AddAnalysis";
import {ApplyResult} from "../../generated/api/ApplyResult";
import {BackupDto} from "../../generated/api/BackupDto";
import {BackupList} from "../../generated/api/BackupList";
import {ChangeSetAnalysis} from "../../generated/api/ChangeSetAnalysis";
import {MigrateAnalysis} from "../../generated/api/MigrateAnalysis";
import {RestoreAnalysis} from "../../generated/api/RestoreAnalysis";
import {BinTableInfo} from "../../generated/api/BinTableInfo";
import {PageInfo} from "../../generated/api/PageInfo";
import {getConfig} from "./config";

/** A row of the BIN table: every property is a string (a legacy row may lack some). */
export type BinRow = Readonly<Record<string, string | undefined>>;

export interface BinTableRowsPage {
    readonly rows: ReadonlyArray<BinRow>;
    readonly page_info: PageInfo;
}

export interface RowFilters {
    readonly bin: string;
    readonly abi: string;
    readonly circuit: string;
}

/** Reading the table is quick; analysing a file also reads the whole table and plans, so it gets more time. */
const READ_TIMEOUT_MS = 15000;
const ANALYZE_TIMEOUT_MS = 60000;
/** An apply reads the table, stores the backup, writes in batches and reads again to verify. */
const APPLY_TIMEOUT_MS = 120000;

/** One manual change of a row (see the BE `ChangeSetRequest`). */
export interface ChangeOperation {
    readonly kind: "insert" | "update" | "delete";
    readonly partition_key?: string;
    readonly row_key?: string;
    readonly values?: Readonly<Record<string, string>>;
}

const baseUrl = (): string => `${getConfig("APICONFIG_HOST") as string}${getConfig("APICONFIG_BASEPATH") as string}/bin-table`;

/** Same authentication as the other raw-axios pages (see MassiveLoading): MSAL id token as bearer. */
const authHeaders = async (instance: IPublicClientApplication, account: AccountInfo) => {
    const response = await instance.acquireTokenSilent({...loginRequest, account});
    return {Authorization: `Bearer ${response.idToken}`};
};

export const fetchInfo = async (instance: IPublicClientApplication, account: AccountInfo): Promise<BinTableInfo> => {
    const response = await axios.get<BinTableInfo>(`${baseUrl()}/info`, {
        headers: await authHeaders(instance, account),
        timeout: READ_TIMEOUT_MS
    });
    return response.data;
};

export const fetchRows = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    filters: RowFilters,
    page: number,
    limit: number
): Promise<BinTableRowsPage> => {
    // empty filters are not sent at all
    const params = Object.fromEntries(
        Object.entries({...filters, page, limit}).filter(([, value]) => value !== "")
    );
    const response = await axios.get<BinTableRowsPage>(`${baseUrl()}/rows`, {
        headers: await authHeaders(instance, account),
        params,
        timeout: READ_TIMEOUT_MS
    });
    return response.data;
};

/** Dry-run of "add": uploads the Excel, nothing is written on the server. */
export const analyzeAdd = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    file: File,
    update: boolean
): Promise<AddAnalysis> => {
    const data = new FormData();
    data.append("file", file);
    const response = await axios.post<AddAnalysis>(`${baseUrl()}/add/analyze`, data, {
        headers: {...(await authHeaders(instance, account)), "Content-Type": "multipart/form-data"},
        params: {update},
        timeout: ANALYZE_TIMEOUT_MS
    });
    return response.data;
};

/**
 * Analyses the PSP Excel again and saves the result as an Excel report to hand to the PSP. The file is called like the
 * uploaded one, without extension, plus "-report.xlsx".
 */
export const downloadAddReport = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    file: File,
    update: boolean
): Promise<void> => {
    const data = new FormData();
    data.append("file", file);
    const response = await axios.post<Blob>(`${baseUrl()}/add/analyze/report`, data, {
        headers: {...(await authHeaders(instance, account)), "Content-Type": "multipart/form-data"},
        params: {update},
        responseType: "blob",
        timeout: ANALYZE_TIMEOUT_MS
    });
    const objectUrl = window.URL.createObjectURL(response.data);
    const anchor = document.createElement("a");
    // eslint-disable-next-line functional/immutable-data
    anchor.href = objectUrl;
    // eslint-disable-next-line functional/immutable-data
    anchor.download = `${file.name.replace(/\.[^.]*$/, "")}-report.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(objectUrl);
};

/** Multipart body of an upload; the optional fields are left out when empty. */
const uploadBody = (file: File, fields: Readonly<Record<string, string>> = {}): FormData => {
    const data = new FormData();
    data.append("file", file);
    Object.entries(fields).filter(([, value]) => value !== "").forEach(([name, value]) => data.append(name, value));
    return data;
};

const multipartHeaders = async (instance: IPublicClientApplication, account: AccountInfo) =>
    ({...(await authHeaders(instance, account)), "Content-Type": "multipart/form-data"});

/** Applies the PSP Excel: the server stores a backup first, then writes. */
export const applyAdd = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    file: File,
    update: boolean,
    fingerprint: string,
    label: string
): Promise<ApplyResult> => {
    const response = await axios.post<ApplyResult>(`${baseUrl()}/add/apply`, uploadBody(file, {fingerprint, label}), {
        headers: await multipartHeaders(instance, account),
        params: {update},
        timeout: APPLY_TIMEOUT_MS
    });
    return response.data;
};

export const analyzeMigrate = async (instance: IPublicClientApplication, account: AccountInfo, file: File): Promise<MigrateAnalysis> => {
    const response = await axios.post<MigrateAnalysis>(`${baseUrl()}/migrate/analyze`, uploadBody(file), {
        headers: await multipartHeaders(instance, account),
        timeout: ANALYZE_TIMEOUT_MS
    });
    return response.data;
};

export const applyMigrate = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    file: File,
    fingerprint: string,
    label: string
): Promise<ApplyResult> => {
    const response = await axios.post<ApplyResult>(`${baseUrl()}/migrate/apply`, uploadBody(file, {fingerprint, label}), {
        headers: await multipartHeaders(instance, account),
        timeout: APPLY_TIMEOUT_MS
    });
    return response.data;
};

/**
 * One page of the backups taken in the period, newest first (ISO-8601; a date alone covers the whole
 * day). Empty dates are not sent. The server cuts the pages, `page` starts from 0.
 */
export const listBackups = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    from: string,
    to: string,
    page: number,
    limit: number
): Promise<BackupList> => {
    const dates = Object.fromEntries(Object.entries({from, to}).filter(([, value]) => value !== ""));
    const response = await axios.get<BackupList>(`${baseUrl()}/backups`, {
        headers: await authHeaders(instance, account),
        params: {...dates, page, limit},
        timeout: ANALYZE_TIMEOUT_MS
    });
    return response.data;
};

/** Deletes one backup for good. `fileName` is the part after the table: `yyyyMMddTHHmmssZ_operation.csv`. */
export const deleteBackup = async (instance: IPublicClientApplication, account: AccountInfo, fileName: string): Promise<void> => {
    await axios.delete(`${baseUrl()}/backups/${encodeURIComponent(fileName)}`, {
        headers: await authHeaders(instance, account),
        timeout: ANALYZE_TIMEOUT_MS
    });
};

export const createBackup = async (instance: IPublicClientApplication, account: AccountInfo, label: string): Promise<BackupDto> => {
    const response = await axios.post<BackupDto>(`${baseUrl()}/backups`, {label}, {
        headers: await authHeaders(instance, account),
        timeout: APPLY_TIMEOUT_MS
    });
    return response.data;
};

export const analyzeRestore = async (instance: IPublicClientApplication, account: AccountInfo, backupName: string): Promise<RestoreAnalysis> => {
    const response = await axios.post<RestoreAnalysis>(`${baseUrl()}/restore/analyze`, {backup_name: backupName}, {
        headers: await authHeaders(instance, account),
        timeout: ANALYZE_TIMEOUT_MS
    });
    return response.data;
};

export const applyRestore = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    backupName: string,
    fingerprint: string,
    label: string
): Promise<ApplyResult> => {
    const response = await axios.post<ApplyResult>(`${baseUrl()}/restore/apply`, {backup_name: backupName, fingerprint, label}, {
        headers: await authHeaders(instance, account),
        timeout: APPLY_TIMEOUT_MS
    });
    return response.data;
};

export const analyzeChanges = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    operations: ReadonlyArray<ChangeOperation>
): Promise<ChangeSetAnalysis> => {
    const response = await axios.post<ChangeSetAnalysis>(`${baseUrl()}/changes/analyze`, {operations}, {
        headers: await authHeaders(instance, account),
        timeout: ANALYZE_TIMEOUT_MS
    });
    return response.data;
};

export const applyChanges = async (
    instance: IPublicClientApplication,
    account: AccountInfo,
    operations: ReadonlyArray<ChangeOperation>,
    fingerprint: string,
    label: string
): Promise<ApplyResult> => {
    const response = await axios.post<ApplyResult>(
        `${baseUrl()}/changes/apply`,
        {operations, fingerprint, ...(label === "" ? {} : {label})},
        {headers: await authHeaders(instance, account), timeout: APPLY_TIMEOUT_MS}
    );
    return response.data;
};

/** The table changed after the analysis (HTTP 409): the analysis must be repeated. */
export const isConflict = (err: unknown): boolean =>
    (err as {response?: {status?: number}})?.response?.status === 409;

/** Readable message of a failed call: the ProblemJson detail when the BE sent one. */
export const errorMessage = (err: unknown): string => {
    const response = (err as {response?: {status?: number; data?: {detail?: string}}})?.response;
    if (response?.data?.detail) {
        return response.data.detail;
    }
    // The gateway answers 401 without a ProblemJson, both for a user outside the writers group and for an expired token
    return response?.status === 401
        ? "Non sei autorizzato a eseguire questa operazione, oppure la sessione è scaduta. Se il problema continua, esci e rientra."
        : "Servizio non raggiungibile";
};
