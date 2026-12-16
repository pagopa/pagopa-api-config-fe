import axios from "axios";
import {IPublicClientApplication, AccountInfo} from "@azure/msal-browser";
import {loginRequest} from "../authConfig";
import {AddAnalysis} from "../../generated/api/AddAnalysis";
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

/** Readable message of a failed call: the ProblemJson detail when the BE sent one. */
export const errorMessage = (err: unknown): string => {
    const detail = (err as {response?: {data?: {detail?: string}}})?.response?.data?.detail;
    return detail ?? "Servizio non raggiungibile";
};
