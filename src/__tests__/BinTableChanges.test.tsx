import React, {useEffect} from "react";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableChanges from "../pages/bintable/BinTableChanges";
import {ChangeBasketProvider, useChangeBasket} from "../util/ChangeBasket";
import {ChangeOperation} from "../util/binTableApi";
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
const row = {PartitionKey: "402360", RowKey: "402360", ABI: "36081", CIRCUIT: "VISA", LOW_RANGE: "4023600000000000000", HIGH_RANGE: "4023609999999999999", PRODUCT_CATEGORY: "D"};
const base = {info, fingerprint: "fp", accepted: true, changes: [], overlaps: [], errors: [], warnings: [], summary_by_code: {}};
const updateOp: ChangeOperation = {kind: "update", partition_key: "402360", row_key: "402360", values: {CIRCUIT: "MASTERCARD"}};
const deleteOp: ChangeOperation = {kind: "delete", partition_key: "510000", row_key: "510000"};
const insertOp: ChangeOperation = {kind: "insert", values: {BIN: "535500", ABI: "03069"}};
const twoChanges = [
    {operation: 1, kind: "update", before: row, after: {...row, CIRCUIT: "MASTERCARD"}},
    {operation: 2, kind: "delete", before: {...row, PartitionKey: "510000", RowKey: "510000"}}
];
const applied = {applied: true, completed: true, verified: true, written: 2, failed: 0, not_attempted: 0, failures: [], warnings: [],
    backup: {blob_name: "t/20261210T090000Z_row-edit.csv", created_utc: "2026-12-10T09:00:00Z", label: "", operation: "row-edit", source_file: ""}};

/** Puts the operations in the basket once, like the table page does. */
const Seed = ({operations}: {readonly operations: ReadonlyArray<ChangeOperation>}) => {
    const basket = useChangeBasket();
    useEffect(() => operations.forEach(basket.add), []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
};

const renderPage = (operations: ReadonlyArray<ChangeOperation> = [updateOp, deleteOp]) =>
    render(<MemoryRouter><ChangeBasketProvider><Seed operations={operations}/><BinTableChanges/></ChangeBasketProvider></MemoryRouter>);

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.isConflict as jest.Mock).mockImplementation((err: any) => err?.response?.status === 409);
});

test("an empty basket says so and has nothing to analyze", () => {
    renderPage([]);

    expect(screen.getByText(/Nessuna modifica in coda/)).toBeInTheDocument();
    expect(screen.getByText("Analizza")).toBeDisabled();
});

test("lists the queued operations with their position and lets the user remove one or all", () => {
    renderPage();

    const list = screen.getByTestId("operation-list");
    expect(within(list).getByText("402360/402360")).toBeInTheDocument();
    expect(within(list).getByText("510000/510000")).toBeInTheDocument();

    fireEvent.click(within(list).getAllByText("Rimuovi")[0]);
    expect(within(screen.getByTestId("operation-list")).queryByText("402360/402360")).toBeNull();

    fireEvent.click(screen.getByText("Svuota"));
    expect(screen.getByText(/Nessuna modifica in coda/)).toBeInTheDocument();
});

test("a new row is listed by its BIN", () => {
    renderPage([insertOp]);

    expect(within(screen.getByTestId("operation-list")).getByText(/BIN 535500/)).toBeInTheDocument();
});

test("the analysis shows before and after of every operation and sends the queued operations", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    renderPage();

    fireEvent.click(screen.getByText("Analizza"));

    const changes = await screen.findByTestId("change-list");
    expect(changes).toHaveTextContent("CIRCUIT");
    expect(changes).toHaveTextContent("VISA");
    expect(changes).toHaveTextContent("MASTERCARD");
    expect(changes).toHaveTextContent("510000");
    expect(api.analyzeChanges).toHaveBeenCalledWith(expect.anything(), expect.anything(), [updateOp, deleteOp]);
});

test("errors and warnings name the operation they refer to", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({
        ...base, accepted: false,
        errors: [{code: "ROW-E02", row: 2, message: "No row with key 510000/510000"}],
        warnings: [{code: "ROW-W03", row: 1, message: "BIN not covered"}]
    });
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));

    expect((await screen.findAllByRole("columnheader", {name: "Operazione"}))).toHaveLength(2);
    expect(screen.getByText("No row with key 510000/510000").closest("tr")).toHaveTextContent("ROW-E022");
    expect(screen.getByText("ROW-E02")).toBeInTheDocument();
    expect(screen.getByText("ROW-W03")).toBeInTheDocument();
    expect(screen.getByText("Applica")).toBeDisabled();
});

test("overlaps are drawn for the operations that collide with other rows", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({
        ...base, changes: twoChanges,
        overlaps: [{
            row: 1, bin: "402360", padded_bin: "4023600000000000000", abi: "36081",
            low_range: "4023600000000000000", high_range: "4023609999999999999",
            conflicts: [{source: "table", partition_key: "402361", abi: "07601", low_range: "4023605000000000000", high_range: "4023619999999999999"}]
        }]
    });
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));

    expect(await screen.findByTestId("range-lanes")).toBeInTheDocument();
    expect(screen.getByText("Operazione 1")).toBeInTheDocument();
});

test("a failing analysis shows the message", async () => {
    (api.analyzeChanges as jest.Mock).mockRejectedValue(new Error("503"));
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-changes-error")).toBeNull();
});

test("changing the basket after the analysis discards it, so what is applied is what was analyzed", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("change-list");

    fireEvent.click(within(screen.getByTestId("operation-list")).getAllByText("Rimuovi")[0]);

    expect(screen.queryByTestId("change-list")).toBeNull();
    expect(screen.queryByText("Applica")).toBeNull();
});

test("confirming applies the queued operations with the fingerprint and the label, then empties the basket", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    (api.applyChanges as jest.Mock).mockResolvedValue(applied);
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("change-list");

    fireEvent.click(screen.getByText("Applica"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "correzione circuito"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(await screen.findByText(/Applicato: 2 righe scritte/)).toBeInTheDocument();
    expect(api.applyChanges).toHaveBeenCalledWith(expect.anything(), expect.anything(), [updateOp, deleteOp], "fp", "correzione circuito");
    expect(screen.getByText(/Nessuna modifica in coda/)).toBeInTheDocument();
});

test("an apply that stopped halfway is a warning and the basket is kept", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    (api.applyChanges as jest.Mock).mockResolvedValue({...applied, completed: false, verified: false, failed: 1, failures: [{operation: "replace", partition_key: "402360", row_key: "402360", error: "412"}]});
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("change-list");
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    expect(await screen.findByText(/non è stata completata/)).toBeInTheDocument();
    expect(screen.queryByText(/Applicato:/)).toBeNull();
    expect(screen.getByTestId("operation-list")).toBeInTheDocument();
});

test("a conflict (409) asks to analyze again and the user can", async () => {
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    (api.applyChanges as jest.Mock).mockRejectedValue({response: {status: 409}});
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));
    await screen.findByTestId("change-list");
    fireEvent.click(screen.getByText("Applica"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith(expect.stringMatching(/La tabella è cambiata dopo l'analisi/)));
    expect(screen.getByTestId("change-list")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Rianalizza"));
    await waitFor(() => expect(api.analyzeChanges).toHaveBeenCalledTimes(2));
});

test("a reader can analyze the queued operations but cannot apply them", async () => {
    mockAccounts = mockReader;
    (api.analyzeChanges as jest.Mock).mockResolvedValue({...base, changes: twoChanges});
    renderPage();
    fireEvent.click(screen.getByText("Analizza"));

    await screen.findByTestId("change-list");
    expect(screen.getByText("Applica")).toBeDisabled();
});
