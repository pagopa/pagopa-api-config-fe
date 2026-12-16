import React from "react";
import {fireEvent, render, screen} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableMigrate from "../pages/bintable/BinTableMigrate";
import * as api from "../util/binTableApi";

/**
 * @jest-environment jsdom
 */

jest.mock("@azure/msal-react", () => {
    const msal = {instance: {}, accounts: [{}]};
    return {useMsal: () => msal};
});
jest.mock("../util/binTableApi");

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
    expect(events).toHaveTextContent("fuori dal range");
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

    expect(await screen.findByText(/La tabella è cambiata dopo l'analisi: rianalizza/)).toBeInTheDocument();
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
    expect(await screen.findByTestId("bin-table-migrate-error")).toHaveTextContent("boom");

    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("section-updates");
    fireEvent.change(document.getElementById("bin-table-migrate-file") as HTMLInputElement, {target: {files: [new File(["y"], "other.csv")]}});
    expect(screen.queryByTestId("section-updates")).toBeNull();
});
