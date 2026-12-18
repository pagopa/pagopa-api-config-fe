import React from "react";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableAdd from "../pages/bintable/BinTableAdd";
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
const base = {info, fingerprint: "fp", accepted: true, update: false, to_insert: [], insert_rows: [], to_delete: [], abis_replaced: [], errors: [], warnings: [], summary_by_code: {}, overlaps: []};

const upload = () => {
    const file = new File(["x"], "psp.xlsx");
    fireEvent.change(document.getElementById("bin-table-file") as HTMLInputElement, {target: {files: [file]}});
    fireEvent.click(screen.getByText("Analizza"));
    return file;
};

const renderPage = () => render(<MemoryRouter><BinTableAdd/></MemoryRouter>);

const applied = {applied: true, completed: true, verified: true, written: 1, failed: 0, not_attempted: 0, failures: [], warnings: [],
    backup: {blob_name: "t/20261209T101451Z_add.csv", created_utc: "2026-12-09T10:14:51Z", label: "", operation: "add", source_file: "psp.xlsx"}};
const acceptedAnalysis = {
    ...base,
    to_insert: [{PartitionKey: "402360", ABI: "07601", LOW_RANGE: "4023600000000000000", HIGH_RANGE: "4023609999999999999"}],
    insert_rows: [2]
};

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.isConflict as jest.Mock).mockImplementation((err: any) => err?.response?.status === 409);
});

test("the analyze button needs a file", () => {
    renderPage();
    expect(screen.getByText("Analizza")).toBeDisabled();
});

test("an accepted file lists the rows to insert", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    renderPage();
    const file = upload();

    expect(await screen.findByText(/File accettato: 1 righe da inserire/)).toBeInTheDocument();
    expect(screen.getByText("4023609999999999999")).toBeInTheDocument();
    expect(api.analyzeAdd).toHaveBeenCalledWith(expect.anything(), expect.anything(), file, false);
});

test("neither the page nor the confirmation name the environment or the table", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    renderPage();
    upload();
    await screen.findByText(/File accettato/);

    expect(screen.queryByText(/pagopauweuafmsaissuerrangetable/)).toBeNull();
    fireEvent.click(screen.getByText("Applica"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(/pagopauweuafmsaissuerrangetable/)).toBeNull();
    expect(screen.queryByText(/UAT/)).toBeNull();
});

test("there is no apply button before the analysis, and a rejected file cannot be applied", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors: [{code: "ADD-E04", message: "bad BIN"}]});
    renderPage();
    expect(screen.queryByText("Applica")).toBeNull();
    upload();

    await screen.findByText(/File rifiutato/);
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("confirming applies the same file with the fingerprint of the analysis and the label, then shows the result", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    (api.applyAdd as jest.Mock).mockResolvedValue(applied);
    renderPage();
    const file = upload();
    await screen.findByText(/File accettato/);

    fireEvent.click(screen.getByText("Applica"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "richiesta PSP"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(await screen.findByText(/Applicato: 1 righe scritte/)).toBeInTheDocument();
    expect(api.applyAdd).toHaveBeenCalledWith(expect.anything(), expect.anything(), file, false, "fp", "richiesta PSP");
    // a second apply of the same analysis is not possible
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("an incomplete apply is shown as a warning with its failures, not as a success", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    (api.applyAdd as jest.Mock).mockResolvedValue({...applied, completed: false, verified: false, failed: 1, failures: [{operation: "insert", partition_key: "402360", row_key: "402360", error: "500"}]});
    renderPage();
    upload();
    await screen.findByText(/File accettato/);
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    expect(await screen.findByText(/non è stata completata/)).toBeInTheDocument();
    expect(screen.queryByText(/Applicato:/)).toBeNull();
});

test("a conflict (409) asks to analyze again and keeps the analysis on screen", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    (api.applyAdd as jest.Mock).mockRejectedValue({response: {status: 409}});
    renderPage();
    upload();
    await screen.findByText(/File accettato/);
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith(expect.stringMatching(/La tabella è cambiata dopo l'analisi: rianalizza/)));
    expect(screen.getByText(/File accettato/)).toBeInTheDocument();
});

test("another failure of the apply shows the message of the server", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    (api.applyAdd as jest.Mock).mockRejectedValue(new Error("422"));
    renderPage();
    upload();
    await screen.findByText(/File accettato/);
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-add-error")).toBeNull();
});

test("choosing another file or changing the update flag discards the analysis", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    renderPage();
    upload();
    await screen.findByText(/File accettato/);

    fireEvent.click(screen.getByLabelText(/Sostituisci tutte le righe/));
    expect(screen.queryByText(/File accettato/)).toBeNull();
});

test("a rejected file shows every error with its code and row", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({
        ...base,
        accepted: false,
        errors: [{code: "ADD-E12", row: 3, message: "BIN duplicated"}, {code: "ADD-E03", message: "numeric ABI"}]
    });
    renderPage();
    upload();

    expect(await screen.findByText(/File rifiutato/)).toBeInTheDocument();
    expect(screen.getByText("ADD-E12")).toBeInTheDocument();
    expect(screen.getByText(/BIN duplicated/)).toBeInTheDocument();
    expect(screen.getByText("ADD-E03")).toBeInTheDocument();
});

test("overlaps are drawn as lanes with the conflict zone highlighted", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({
        ...base,
        accepted: false,
        overlaps: [{
            row: 2, bin: "402360", padded_bin: "4023600000000000000", abi: "07601",
            low_range: "4023600000000000000", high_range: "4023609999999999999",
            conflicts: [{source: "table", partition_key: "402360", abi: "36081", low_range: "4023600000000000000", high_range: "4023605000000000000"}]
        }]
    });
    renderPage();
    upload();

    expect(await screen.findByTestId("range-lanes")).toBeInTheDocument();
    expect(screen.getByText(/Tabella · BIN 402360 · ABI 36081/)).toBeInTheDocument();
    // the colliding part is the range of the table row, which lies inside the file row
    expect(screen.getByTestId("conflict-zone")).toHaveTextContent("4023600000000000000 – 4023605000000000000");
    expect(screen.getByTestId("overlap-list")).toBeInTheDocument();
});

test("the update flag is sent to the server", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(base);
    renderPage();
    fireEvent.click(screen.getByLabelText(/Sostituisci tutte le righe/));
    upload();

    await waitFor(() => expect(api.analyzeAdd).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), true));
});

test("a failing call shows the error message", async () => {
    (api.analyzeAdd as jest.Mock).mockRejectedValue(new Error("503"));
    renderPage();
    upload();

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-add-error")).toBeNull();
});

test("long lists of findings scroll inside their own area", async () => {
    const errors = Array.from({length: 50}, (_, index) => ({code: "ADD-E08", row: index + 2, message: "too short"}));
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors});
    renderPage();
    upload();

    const list = await screen.findByTestId("finding-list");
    expect(within(list).getAllByRole("row")).toHaveLength(51); // header + 50 findings
    expect(list).toHaveStyle("overflow-y: auto");
});

test("blocking errors come first, then the overlaps, then the warnings", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({
        ...base, accepted: false,
        errors: [{code: "ADD-E12", row: 3, message: "inside"}],
        warnings: [{code: "ADD-W01", row: 4, message: "category"}],
        overlaps: [{row: 3, bin: "5", padded_bin: "50000000", abi: "1", low_range: "5000000000000000000", high_range: "5999999999999999999", conflicts: []}]
    });
    renderPage();
    upload();

    const errors = await screen.findByText(/Errori bloccanti/);
    const overlaps = screen.getByTestId("overlap-heading");
    const warnings = screen.getByText(/Avvisi/);
    expect(errors.compareDocumentPosition(overlaps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(overlaps.compareDocumentPosition(warnings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("analyze and apply share the same style, analyze has a magnifier and a disabled apply is faded and not clickable", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors: [{code: "ADD-E04", message: "bad BIN"}]});
    renderPage();
    expect(screen.getByText("Analizza")).toHaveClass("btn-primary");
    expect(screen.getByText("Analizza").querySelector("svg")).not.toBeNull();
    upload();
    await screen.findByText(/File rifiutato/);

    expect(screen.getByText("Applica")).toHaveClass("btn-primary");
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("the page is called Carica File like the button that leads to it", () => {
    renderPage();
    expect(screen.getByRole("heading", {name: "Carica File"})).toBeInTheDocument();
});

test("a reader can analyze a file but cannot apply it", async () => {
    mockAccounts = mockReader;
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    renderPage();
    upload();

    expect(await screen.findByText(/File accettato/)).toBeInTheDocument();
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("a successful apply also raises a success toast, and the result stays on the page", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    (api.applyAdd as jest.Mock).mockResolvedValue(applied);
    renderPage();
    upload();
    await screen.findByText(/File accettato/);

    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    expect(await screen.findByText(/Applicato: 1 righe scritte/)).toBeInTheDocument();
    expect(notify.notifyApplied).toHaveBeenCalledWith(applied);
});


test("a report can be downloaded when the analysis has something to fix", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors: [{code: "ADD-E08", row: 2, message: "too short"}]});
    (api.downloadAddReport as jest.Mock).mockResolvedValue(undefined);
    renderPage();
    const file = upload();

    fireEvent.click(await screen.findByText("Scarica report"));

    await waitFor(() => expect(api.downloadAddReport).toHaveBeenCalledWith(expect.anything(), expect.anything(), file, false));
});

test("a clean analysis has no report to download", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(acceptedAnalysis);
    renderPage();
    upload();
    await screen.findByText(/File accettato/);

    expect(screen.queryByText("Scarica report")).toBeNull();
});

test("a reader can download the report like a writer", async () => {
    mockAccounts = mockReader;
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, warnings: [{code: "ADD-W01", row: 3, message: "category"}]});
    renderPage();
    upload();

    expect(await screen.findByText("Scarica report")).toBeEnabled();
});

test("a failing report download shows the error", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors: [{code: "ADD-E08", row: 2, message: "x"}]});
    (api.downloadAddReport as jest.Mock).mockRejectedValue(new Error("503"));
    renderPage();
    upload();

    fireEvent.click(await screen.findByText("Scarica report"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
});
