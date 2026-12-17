import React from "react";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableRestore from "../pages/bintable/BinTableRestore";
import {WRITERS_GROUP_ID} from "../util/permissions";
import * as api from "../util/binTableApi";
import * as notify from "../util/notify";

/**
 * @jest-environment jsdom
 */

// stable references: new accounts or instance objects on every render would re-trigger the page effects forever
const mockInstance = {};
const mockWriter = [{idTokenClaims: {groups: [WRITERS_GROUP_ID]}}];
const mockReader = [{idTokenClaims: {groups: ["some-other-group"]}}];
// eslint-disable-next-line functional/no-let
let mockAccounts = mockWriter;
jest.mock("@azure/msal-react", () => ({useMsal: () => ({instance: mockInstance, accounts: mockAccounts})}));
jest.mock("../util/binTableApi");
jest.mock("../util/notify");

const info = {environment: "UAT", table_name: "pagopauweuafmsaissuerrangetable", storage_account: "pagopauafm"};
const BACKUP = "t/20261209T101451Z_add.csv";
const backup = {blob_name: BACKUP, created_utc: "2026-12-09T10:14:51Z", label: "richiesta 42", operation: "add", source_file: "psp.xlsx", row_count: 3};
const r = (bin: string, abi: string) => ({PartitionKey: bin, RowKey: bin, ABI: abi, CIRCUIT: "VISA", LOW_RANGE: `${bin}0000000000000`, HIGH_RANGE: `${bin}9999999999999`});
const analysis = {
    info, fingerprint: "fp", backup, accepted: true, unchanged: 7, note: "NOTE-FROM-SERVER",
    to_insert: [r("510000", "03069")], to_replace: [r("402360", "07601"), r("402361", "07601")], to_delete: [r("777777", "11111")],
    errors: [], warnings: []
};
const applied = {applied: true, completed: true, verified: true, written: 4, failed: 0, not_attempted: 0, failures: [], warnings: [],
    backup: {...backup, operation: "pre-restore", blob_name: "t/20261210T090000Z_pre-restore.csv", source_file: ""}};

const renderPage = (path = `/bin-table/restore?backup=${encodeURIComponent(BACKUP)}`) =>
    render(<MemoryRouter initialEntries={[path]}><BinTableRestore/></MemoryRouter>);

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.isConflict as jest.Mock).mockImplementation((err: any) => err?.response?.status === 409);
    (api.analyzeRestore as jest.Mock).mockResolvedValue(analysis);
});

test("without a backup in the address it asks to choose one", () => {
    renderPage("/bin-table/restore");

    expect(screen.getByText(/Scegli un backup/)).toBeInTheDocument();
    expect(api.analyzeRestore).not.toHaveBeenCalled();
});

test("analyzes the backup of the address and shows its identity as a labelled table, then the counts", async () => {
    renderPage();

    const info = await screen.findByTestId("backup-info");
    expect(api.analyzeRestore).toHaveBeenCalledWith(expect.anything(), expect.anything(), BACKUP);
    const cells = within(info).getAllByRole("row").map((tr) => Array.from(tr.querySelectorAll("th,td")).map((cell) => cell.textContent));
    expect(cells).toEqual([
        ["File", "20261209T101451Z_add.csv"],
        ["Operazione", "add"],
        ["Data (UTC)", "2026-12-09 10:14:51"],
        ["Etichetta", "richiesta 42"],
        ["File di origine", "psp.xlsx"],
        ["Righe", "3"]
    ]);
    expect(screen.getByTestId("count-insert")).toHaveTextContent("1");
    expect(screen.getByTestId("count-replace")).toHaveTextContent("2");
    expect(screen.getByTestId("count-delete")).toHaveTextContent("1");
    expect(screen.getByTestId("count-unchanged")).toHaveTextContent("7");
});

test("the explanatory note of the server is not shown", async () => {
    renderPage();
    await screen.findByTestId("backup-info");

    expect(screen.queryByText("NOTE-FROM-SERVER")).toBeNull();
});

test("a backup without label or source file shows only the rows that have a value", async () => {
    (api.analyzeRestore as jest.Mock).mockResolvedValue({...analysis, backup: {...backup, label: "", source_file: ""}});
    renderPage();

    const info = await screen.findByTestId("backup-info");
    expect(within(info).queryByText("Etichetta")).toBeNull();
    expect(within(info).queryByText("File di origine")).toBeNull();
    expect(within(info).getByText("Operazione")).toBeInTheDocument();
});

test("lists the rows of each group in its own scrollable area", async () => {
    renderPage();
    await screen.findByTestId("backup-info");

    expect(screen.getByTestId("rows-insert")).toHaveTextContent("510000");
    expect(screen.getByTestId("rows-replace")).toHaveTextContent("402361");
    expect(screen.getByTestId("rows-delete")).toHaveTextContent("777777");
    expect(screen.getByTestId("rows-replace")).toHaveStyle("overflow-y: auto");
});

test("confirming restores with the fingerprint and the label, then shows the result", async () => {
    (api.applyRestore as jest.Mock).mockResolvedValue(applied);
    renderPage();
    await screen.findByTestId("backup-info");

    fireEvent.click(screen.getByText("Ripristina"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "rollback"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(await screen.findByText(/Applicato: 4 righe scritte/)).toBeInTheDocument();
    expect(api.applyRestore).toHaveBeenCalledWith(expect.anything(), expect.anything(), BACKUP, "fp", "rollback");
    expect(screen.getByText("Ripristina")).toBeDisabled();
});

test("a backup with a blocking error cannot be restored", async () => {
    (api.analyzeRestore as jest.Mock).mockResolvedValue({...analysis, accepted: false, errors: [{code: "RST-E04", message: "range above Long.MAX"}]});
    renderPage();

    expect(await screen.findByText("RST-E04")).toBeInTheDocument();
    expect(screen.getByText("Ripristina")).toBeDisabled();
});

test("warnings of the backup are shown", async () => {
    (api.analyzeRestore as jest.Mock).mockResolvedValue({...analysis, warnings: [{code: "RST-W01", message: "2 row(s) imprecise"}]});
    renderPage();

    expect(await screen.findByText("RST-W01")).toBeInTheDocument();
});

test("an analysis that fails (missing or corrupted backup) shows the message and offers no restore", async () => {
    (api.analyzeRestore as jest.Mock).mockRejectedValue(new Error("404"));
    renderPage();

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-restore-error")).toBeNull();
    expect(screen.queryByText("Ripristina")).toBeNull();
});

test("a conflict (409) keeps the analysis and the user can analyze again", async () => {
    (api.applyRestore as jest.Mock).mockRejectedValue({response: {status: 409}});
    renderPage();
    await screen.findByTestId("backup-info");
    fireEvent.click(screen.getByText("Ripristina"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith(expect.stringMatching(/La tabella è cambiata dopo l'analisi/)));
    expect(screen.getByTestId("backup-info")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Rianalizza"));
    await waitFor(() => expect(api.analyzeRestore).toHaveBeenCalledTimes(2));
});

test("an apply that stopped halfway is a warning, not a success", async () => {
    (api.applyRestore as jest.Mock).mockResolvedValue({...applied, completed: false, verified: false, failed: 1, failures: [{operation: "upsert", partition_key: "1", row_key: "1", error: "500"}]});
    renderPage();
    await screen.findByTestId("backup-info");
    fireEvent.click(screen.getByText("Ripristina"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    expect(await screen.findByText(/non è stata completata/)).toBeInTheDocument();
    expect(screen.queryByText(/Applicato:/)).toBeNull();
});

test("a reader can analyze a restore but cannot apply it", async () => {
    mockAccounts = mockReader;
    renderPage();
    await screen.findByTestId("backup-info");

    expect(screen.getByText("Ripristina")).toBeDisabled();
});
