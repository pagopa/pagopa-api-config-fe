import React from "react";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableMigrate from "../pages/bintable/BinTableMigrate";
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
const base = {info, fingerprint: "fp", accepted: true, updates: [], not_found: [], abi_mismatches: [], multi_row: [], range_events: [], errors: [], warnings: [], summary_by_code: {}};
const update = {bin: "402360", partition_key: "402360", row_key: "402360", abi_from: "36081", abi_to: "09999", row: 2};
const applied = {applied: true, completed: true, verified: true, written: 1, failed: 0, not_attempted: 0, failures: [], warnings: [],
    backup: {blob_name: "t/20261210T090000Z_migrate.csv", created_utc: "2026-12-10T09:00:00Z", label: "", operation: "migrate", source_file: "moves.csv"}};

const renderPage = () => render(<MemoryRouter><BinTableMigrate/></MemoryRouter>);
const upload = () => {
    const file = new File(["x"], "moves.csv");
    fireEvent.change(document.getElementById("bin-table-migrate-file") as HTMLInputElement, {target: {files: [file]}});
    fireEvent.click(screen.getByText("Analizza"));
    return file;
};

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.isConflict as jest.Mock).mockImplementation((err: any) => err?.response?.status === 409);
});

test("the analyze button needs a file and there is no apply before the analysis", () => {
    renderPage();

    expect(screen.getByText("Analizza")).toBeDisabled();
    expect(screen.queryByText("Applica")).toBeNull();
});

test("the updates are listed with the ABI change and their CSV line", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    renderPage();
    const file = upload();

    const updates = await screen.findByTestId("section-updates");
    expect(updates).toHaveTextContent("402360");
    expect(updates).toHaveTextContent("36081");
    expect(updates).toHaveTextContent("09999");
    expect(updates).toHaveStyle("overflow-y: auto");
    expect(api.analyzeMigrate).toHaveBeenCalledWith(expect.anything(), expect.anything(), file);
});

test("only the sections that have something are shown", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({
        ...base,
        updates: [update],
        not_found: [{bin: "999999", expected_abi: "36081", row: 3}],
        abi_mismatches: [{bin: "510000", expected_abi: "03069", actual_abi: "11111", partition_key: "510000", row_key: "510000", row: 4}],
        multi_row: [{bin: "402361", total: 3, updated: 2}],
        range_events: [{
            bin: "402360", padded_bin: "4023600000000000000", source_in_range: false,
            source: {abi: "36081", low_range: "4023610000000000000", high_range: "4023619999999999999", partition_key: "402360", row_key: "402360"},
            additional: [{abi: "07601", low_range: "4023600000000000000", high_range: "4023609999999999999", partition_key: "402360", row_key: "x"}]
        }]
    });
    renderPage();
    upload();

    expect(await screen.findByTestId("section-not-found")).toHaveTextContent("999999");
    expect(screen.getByTestId("section-abi-mismatch")).toHaveTextContent("11111");
    expect(screen.getByTestId("section-multi-row")).toHaveTextContent("402361");
    const events = screen.getByTestId("section-range-events");
    expect(events).toHaveTextContent("4023600000000000000");
    expect(events).toHaveTextContent("Fuori dal range");
    expect(events).toHaveTextContent("07601");
});

test("empty sections are not rendered", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    renderPage();
    upload();
    await screen.findByTestId("section-updates");

    expect(screen.queryByTestId("section-not-found")).toBeNull();
    expect(screen.queryByTestId("section-range-events")).toBeNull();
});

test("a rejected file shows its errors and cannot be applied", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, accepted: false, errors: [{code: "MIG-E04", row: 3, message: "BIN is not made of digits"}]});
    renderPage();
    upload();

    expect(await screen.findByText(/File rifiutato/)).toBeInTheDocument();
    expect(screen.getByText("MIG-E04")).toBeInTheDocument();
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("a file with nothing to update cannot be applied", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, not_found: [{bin: "9", expected_abi: "1", row: 2}]});
    renderPage();
    upload();

    expect(await screen.findByText(/Nessuna riga da aggiornare/)).toBeInTheDocument();
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("confirming applies the same file with the fingerprint and the label, then shows the result", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    (api.applyMigrate as jest.Mock).mockResolvedValue(applied);
    renderPage();
    const file = upload();
    await screen.findByTestId("section-updates");

    fireEvent.click(screen.getByText("Applica"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "spostamenti dicembre"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(await screen.findByText(/Applicato: 1 righe scritte/)).toBeInTheDocument();
    expect(api.applyMigrate).toHaveBeenCalledWith(expect.anything(), expect.anything(), file, "fp", "spostamenti dicembre");
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("a conflict (409) asks to analyze again and keeps the analysis", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    (api.applyMigrate as jest.Mock).mockRejectedValue({response: {status: 409}});
    renderPage();
    upload();
    await screen.findByTestId("section-updates");
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith(expect.stringMatching(/La tabella è cambiata dopo l'analisi: rianalizza/)));
    expect(screen.getByTestId("section-updates")).toBeInTheDocument();
});

test("an apply that stopped halfway is a warning, not a success", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    (api.applyMigrate as jest.Mock).mockResolvedValue({...applied, completed: false, verified: false, failed: 1, failures: [{operation: "merge", partition_key: "402360", row_key: "402360", error: "412"}]});
    renderPage();
    upload();
    await screen.findByTestId("section-updates");
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    expect(await screen.findByText(/non è stata completata/)).toBeInTheDocument();
    expect(screen.queryByText(/Applicato:/)).toBeNull();
});

test("a failing analysis shows the message, and a new file discards the analysis", async () => {
    (api.analyzeMigrate as jest.Mock).mockRejectedValueOnce(new Error("500")).mockResolvedValue({...base, updates: [update]});
    renderPage();
    upload();
    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-migrate-error")).toBeNull();

    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("section-updates");
    fireEvent.change(document.getElementById("bin-table-migrate-file") as HTMLInputElement, {target: {files: [new File(["y"], "other.csv")]}});
    expect(screen.queryByTestId("section-updates")).toBeNull();
});

test("the instructions are not under the title: a question mark next to the file label opens them", async () => {
    renderPage();

    expect(screen.queryByText(/dry-run/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Istruzioni del file"));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("BIN;ABI_FROM;ABI_TO")).toBeInTheDocument();
    expect(dialog.getByText(/dry-run/)).toBeInTheDocument();
});

const eventAnalysis = {
    ...base,
    range_events: [{
        bin: "671138", padded_bin: "6711380000000000000", source_in_range: true,
        source: {abi: "36081", low_range: "6711380000000000000", high_range: "6711389999999999999", partition_key: "671138", row_key: "320946"},
        additional: [{abi: "32875", low_range: "6705360000000000000", high_range: "6765079999999999999", partition_key: "676507", row_key: "676507"}]
    }, {
        bin: "402360", padded_bin: "4023600000000000000", source_in_range: false,
        source: {abi: "36081", low_range: "4023610000000000000", high_range: "4023619999999999999", partition_key: "402360", row_key: "402360"},
        additional: []
    }]
};

test("the BIN and range findings are a table that says what each column is, with no colored numbers", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue(eventAnalysis);
    renderPage();
    upload();

    const section = await screen.findByTestId("section-range-events");
    ["BIN", "Riga che cambia", "Posizione del BIN", "Altre righe che coprono il BIN"].forEach((header) =>
        expect(within(section).getByRole("columnheader", {name: header})).toBeInTheDocument());
    expect(section.querySelector("code")).toBeNull();

    const [first, second] = within(section).getAllByRole("row").slice(1);
    expect(first).toHaveTextContent("671138");
    expect(first).toHaveTextContent("ABI 36081");
    expect(first).toHaveTextContent("chiave 671138/320946");
    expect(first).toHaveTextContent("6711380000000000000 – 6711389999999999999");
    expect(first).toHaveTextContent("Dentro il range della riga");
    expect(first).toHaveTextContent("ABI 32875");
    expect(second).toHaveTextContent("Fuori dal range della riga");
    expect(second).toHaveTextContent("nessuna");
});

test("the other sections are tables with a header too", async () => {
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({
        ...base,
        not_found: [{bin: "999999", expected_abi: "36081", row: 3}],
        abi_mismatches: [{bin: "510000", expected_abi: "03069", actual_abi: "11111", partition_key: "510000", row_key: "510000", row: 4}],
        multi_row: [{bin: "402361", total: 3, updated: 2}]
    });
    renderPage();
    upload();

    const notFound = await screen.findByTestId("section-not-found");
    expect(within(notFound).getByRole("columnheader", {name: "ABI atteso"})).toBeInTheDocument();
    expect(notFound).toHaveTextContent("999999");
    const mismatch = screen.getByTestId("section-abi-mismatch");
    expect(within(mismatch).getByRole("columnheader", {name: "ABI trovato"})).toBeInTheDocument();
    expect(mismatch).toHaveTextContent("11111");
    const multi = screen.getByTestId("section-multi-row");
    expect(within(multi).getByRole("columnheader", {name: "Righe aggiornate"})).toBeInTheDocument();
    expect(multi).toHaveTextContent("2 su 3");
});

test("a reader can analyze a file but cannot apply it", async () => {
    mockAccounts = mockReader;
    (api.analyzeMigrate as jest.Mock).mockResolvedValue({...base, updates: [update]});
    renderPage();
    upload();

    await screen.findByTestId("section-updates");
    expect(screen.getByText("Applica")).toBeDisabled();
});
