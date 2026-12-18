import axios from "axios";
import * as api from "../util/binTableApi";

/**
 * @jest-environment jsdom
 */

jest.mock("axios");
jest.mock("../authConfig", () => ({loginRequest: {scopes: []}}));
jest.mock("../util/config", () => ({getConfig: (name: string) => (name === "APICONFIG_HOST" ? "http://host" : "/base")}));

const instance = {acquireTokenSilent: jest.fn().mockResolvedValue({idToken: "tok"})} as any;
const account = {} as any;
const mocked = axios as jest.Mocked<typeof axios>;
const APPLY_TIMEOUT = 120000;

beforeEach(() => {
    jest.clearAllMocks();
    mocked.post.mockResolvedValue({data: {ok: true}});
    mocked.get.mockResolvedValue({data: {ok: true}});
});

const callOf = (spy: jest.Mock) => ({url: spy.mock.calls[0][0], body: spy.mock.calls[0][1], config: spy.mock.calls[0][2]});

test("applyAdd sends the file, the update flag, the fingerprint and the label with the long timeout", async () => {
    const file = new File(["x"], "psp.xlsx");
    await api.applyAdd(instance, account, file, true, "fp", "my label");

    const {url, body, config} = callOf(mocked.post as jest.Mock);
    expect(url).toBe("http://host/base/bin-table/add/apply");
    expect((body as FormData).get("file")).toBe(file);
    expect((body as FormData).get("fingerprint")).toBe("fp");
    expect((body as FormData).get("label")).toBe("my label");
    expect(config.params).toEqual({update: true});
    expect(config.timeout).toBe(APPLY_TIMEOUT);
    expect(config.headers.Authorization).toBe("Bearer tok");
});

test("an empty label is not sent", async () => {
    await api.applyAdd(instance, account, new File(["x"], "a.xlsx"), false, "fp", "");
    expect(((callOf(mocked.post as jest.Mock).body) as FormData).has("label")).toBe(false);
});

test("migrate analyze and apply post the CSV", async () => {
    const file = new File(["x"], "moves.csv");
    await api.analyzeMigrate(instance, account, file);
    expect(callOf(mocked.post as jest.Mock).url).toBe("http://host/base/bin-table/migrate/analyze");

    jest.clearAllMocks();
    mocked.post.mockResolvedValue({data: {}});
    await api.applyMigrate(instance, account, file, "fp", "l");
    const {url, body, config} = callOf(mocked.post as jest.Mock);
    expect(url).toBe("http://host/base/bin-table/migrate/apply");
    expect((body as FormData).get("fingerprint")).toBe("fp");
    expect(config.timeout).toBe(APPLY_TIMEOUT);
});

test("listBackups sends only the dates that are set, with the page and the limit; createBackup posts the label", async () => {
    mocked.get.mockResolvedValue({data: {backups: [], page_info: {page: 1}}});
    const result = await api.listBackups(instance, account, "2026-12-01", "", 1, 20);
    const [getUrl, getConfig] = (mocked.get as jest.Mock).mock.calls[0];
    expect(getUrl).toBe("http://host/base/bin-table/backups");
    expect(getConfig.params).toEqual({from: "2026-12-01", page: 1, limit: 20});
    expect(result).toEqual({backups: [], page_info: {page: 1}});

    await api.createBackup(instance, account, "before the PSP file");
    const post = callOf(mocked.post as jest.Mock);
    expect(post.url).toBe("http://host/base/bin-table/backups");
    expect(post.body).toEqual({label: "before the PSP file"});
});

test("deleteBackup sends a DELETE for the file name, encoded", async () => {
    mocked.delete.mockResolvedValue({status: 204});

    await api.deleteBackup(instance, account, "20261209T101451Z_row-edit.csv");

    const [url, config] = (mocked.delete as jest.Mock).mock.calls[0];
    expect(url).toBe("http://host/base/bin-table/backups/20261209T101451Z_row-edit.csv");
    expect(config.headers.Authorization).toBe("Bearer tok");
});

test("restore analyze and apply post JSON", async () => {
    await api.analyzeRestore(instance, account, "t/20261209T101451Z_add.csv");
    expect(callOf(mocked.post as jest.Mock).body).toEqual({backup_name: "t/20261209T101451Z_add.csv"});

    jest.clearAllMocks();
    mocked.post.mockResolvedValue({data: {}});
    await api.applyRestore(instance, account, "n.csv", "fp", "undo");
    const {url, body, config} = callOf(mocked.post as jest.Mock);
    expect(url).toBe("http://host/base/bin-table/restore/apply");
    expect(body).toEqual({backup_name: "n.csv", fingerprint: "fp", label: "undo"});
    expect(config.timeout).toBe(APPLY_TIMEOUT);
});

test("changes analyze and apply post the operations", async () => {
    const operations = [{kind: "delete", partition_key: "1", row_key: "1"}] as const;
    await api.analyzeChanges(instance, account, operations);
    expect(callOf(mocked.post as jest.Mock).url).toBe("http://host/base/bin-table/changes/analyze");
    expect(callOf(mocked.post as jest.Mock).body).toEqual({operations});

    jest.clearAllMocks();
    mocked.post.mockResolvedValue({data: {}});
    await api.applyChanges(instance, account, operations, "fp", "");
    expect(callOf(mocked.post as jest.Mock).body).toEqual({operations, fingerprint: "fp"});
});

test("isConflict is true only for HTTP 409", () => {
    expect(api.isConflict({response: {status: 409}})).toBe(true);
    expect(api.isConflict({response: {status: 422}})).toBe(false);
    expect(api.isConflict(new Error("x"))).toBe(false);
});

test("errorMessage prefers the detail sent by the BE", () => {
    expect(api.errorMessage({response: {status: 422, data: {detail: "bad ranges"}}})).toBe("bad ranges");
});

test("errorMessage explains a 401 (no permission or expired session) instead of saying the service is down", () => {
    expect(api.errorMessage({response: {status: 401, data: "Unauthorized"}})).toMatch(/non sei autorizzato/i);
});

test("errorMessage falls back to the generic message", () => {
    expect(api.errorMessage(new Error("network"))).toBe("Servizio non raggiungibile");
});


test("downloadAddReport posts the file as a blob request and saves it as <name>-report.xlsx", async () => {
    const blob = new Blob(["x"]);
    mocked.post.mockResolvedValue({data: blob});
    const click = jest.fn();
    const anchor = {click, href: "", download: ""} as unknown as HTMLAnchorElement;
    jest.spyOn(document, "createElement").mockReturnValueOnce(anchor);
    // jsdom has no object URLs
    (window.URL as any).createObjectURL = jest.fn().mockReturnValue("blob:report");
    (window.URL as any).revokeObjectURL = jest.fn();
    const file = new File(["x"], "psp 2024.xlsx");

    await api.downloadAddReport(instance, account, file, true);

    const {url, body, config} = callOf(mocked.post as jest.Mock);
    expect(url).toBe("http://host/base/bin-table/add/analyze/report");
    expect((body as FormData).get("file")).toBe(file);
    expect(config.params).toEqual({update: true});
    expect(config.responseType).toBe("blob");
    expect(config.headers.Authorization).toBe("Bearer tok");
    expect(anchor.href).toBe("blob:report");
    expect(anchor.download).toBe("psp 2024-report.xlsx");
    expect(click).toHaveBeenCalledTimes(1);
    (document.createElement as jest.Mock).mockRestore();
});
