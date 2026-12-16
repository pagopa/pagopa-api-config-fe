import React from "react";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import BinTableAdd from "../pages/bintable/BinTableAdd";
import * as api from "../util/binTableApi";

/**
 * @jest-environment jsdom
 */

// stable references: a new accounts array on every render would re-trigger the page effects forever
jest.mock("@azure/msal-react", () => {
    const msal = {instance: {}, accounts: [{}]};
    return {useMsal: () => msal};
});
jest.mock("../util/binTableApi");

const info = {environment: "UAT", table_name: "pagopauweuafmsaissuerrangetable", storage_account: "pagopauafm"};
const base = {info, accepted: true, update: false, to_insert: [], insert_rows: [], to_delete: [], abis_replaced: [], errors: [], warnings: [], summary_by_code: {}, overlaps: []};

const upload = () => {
    const file = new File(["x"], "psp.xlsx");
    fireEvent.change(document.getElementById("bin-table-file") as HTMLInputElement, {target: {files: [file]}});
    fireEvent.click(screen.getByText("Analizza"));
    return file;
};

beforeEach(() => {
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
});

test("the analyze button needs a file", () => {
    render(<BinTableAdd/>);
    expect(screen.getByText("Analizza")).toBeDisabled();
});

test("an accepted file lists the rows to insert and offers no way to apply", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({
        ...base,
        to_insert: [{PartitionKey: "402360", ABI: "07601", LOW_RANGE: "4023600000000000000", HIGH_RANGE: "4023609999999999999"}],
        insert_rows: [2]
    });
    render(<BinTableAdd/>);
    const file = upload();

    expect(await screen.findByText(/File accettato: 1 righe da inserire/)).toBeInTheDocument();
    expect(screen.getByText("4023609999999999999")).toBeInTheDocument();
    expect(api.analyzeAdd).toHaveBeenCalledWith(expect.anything(), expect.anything(), file, false);
    expect(screen.queryByText(/applica/i)).toBeNull();
});

test("a rejected file shows every error with its code and row", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue({
        ...base,
        accepted: false,
        errors: [{code: "ADD-E12", row: 3, message: "BIN duplicated"}, {code: "ADD-E03", message: "numeric ABI"}]
    });
    render(<BinTableAdd/>);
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
    render(<BinTableAdd/>);
    upload();

    expect(await screen.findByTestId("range-lanes")).toBeInTheDocument();
    expect(screen.getByText(/Tabella · BIN 402360 · ABI 36081/)).toBeInTheDocument();
    // the colliding part is the range of the table row, which lies inside the file row
    expect(screen.getByTestId("conflict-zone")).toHaveTextContent("4023600000000000000 – 4023605000000000000");
    expect(screen.getByTestId("overlap-list")).toBeInTheDocument();
});

test("the update flag is sent to the server", async () => {
    (api.analyzeAdd as jest.Mock).mockResolvedValue(base);
    render(<BinTableAdd/>);
    fireEvent.click(screen.getByLabelText(/Sostituisci tutte le righe/));
    upload();

    await waitFor(() => expect(api.analyzeAdd).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), true));
});

test("a failing call shows the error message", async () => {
    (api.analyzeAdd as jest.Mock).mockRejectedValue(new Error("503"));
    render(<BinTableAdd/>);
    upload();

    expect(await screen.findByTestId("bin-table-add-error")).toHaveTextContent("boom");
});

test("long lists of findings scroll inside their own area", async () => {
    const errors = Array.from({length: 50}, (_, index) => ({code: "ADD-E08", row: index + 2, message: "too short"}));
    (api.analyzeAdd as jest.Mock).mockResolvedValue({...base, accepted: false, errors});
    render(<BinTableAdd/>);
    upload();

    const list = await screen.findByTestId("finding-list");
    expect(list.children).toHaveLength(50);
    expect(list).toHaveStyle("overflow-y: auto");
});
