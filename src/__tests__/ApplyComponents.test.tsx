import React from "react";
import {fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import ConfirmApplyModal from "../components/ConfirmApplyModal";
import ApplyResultPanel from "../components/ApplyResultPanel";
import FindingList from "../components/FindingList";
import CodeLegend from "../components/CodeLegend";
import OverlapList from "../components/OverlapList";
import {OverlapDto} from "../../generated/api/OverlapDto";
import {SourceEnum} from "../../generated/api/Conflict";
import {CHECK_FAMILIES} from "../util/checkCodes";

/**
 * @jest-environment jsdom
 */

const backup = {blob_name: "t/20261209T101451Z_add.csv", created_utc: "2026-12-09T10:14:51Z", label: "", operation: "add", source_file: "psp.xlsx", row_count: 2300};
const result = {applied: true, completed: true, verified: true, written: 3, failed: 0, not_attempted: 0, failures: [], warnings: [], backup};

test("the modal says nothing about the environment and sends the label on confirm", () => {
    const onConfirm = jest.fn();
    render(<ConfirmApplyModal show summary="3 righe da inserire" busy={false} onConfirm={onConfirm} onCancel={jest.fn()}/>);

    expect(screen.getByRole("dialog")).not.toHaveTextContent(/ambiente|tabella pago|weuafm/i);
    expect(screen.getByText("Conferma e applica")).toHaveClass("btn-primary");
    expect(screen.getByText("3 righe da inserire")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Etichetta del backup"), {target: {value: "dopo la richiesta PSP"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(onConfirm).toHaveBeenCalledWith("dopo la richiesta PSP");
});

test("the modal can be cancelled, but neither confirmed nor cancelled while busy", () => {
    const onCancel = jest.fn();
    const {unmount} = render(<ConfirmApplyModal show summary="x" busy={false} onConfirm={jest.fn()} onCancel={onCancel}/>);
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalled();
    unmount();

    render(<ConfirmApplyModal show summary="x" busy onConfirm={jest.fn()} onCancel={onCancel}/>);
    expect(screen.getByText(/Applicazione in corso/)).toBeDisabled();
    expect(screen.getByText("Annulla")).toBeDisabled();
});

test("the modal limits the label to 200 characters", () => {
    render(<ConfirmApplyModal show summary="x" busy={false} onConfirm={jest.fn()} onCancel={jest.fn()}/>);
    expect(screen.getByLabelText("Etichetta del backup")).toHaveAttribute("maxLength", "200");
});

test("a completed and verified result is a success that names the backup and the source file", () => {
    render(<MemoryRouter><ApplyResultPanel result={result}/></MemoryRouter>);

    expect(screen.getByText(/Applicato: 3 righe scritte/)).toBeInTheDocument();
    expect(screen.getByText(/20261209T101451Z_add.csv/)).toBeInTheDocument();
    expect(screen.getByText(/psp.xlsx/)).toBeInTheDocument();
});

test("an incomplete result lists every failure and points to the backups", () => {
    render(
        <MemoryRouter>
            <ApplyResultPanel result={{...result, completed: false, verified: false, written: 1, failed: 2, not_attempted: 4,
                failures: [{operation: "insert", partition_key: "402360", row_key: "402360", error: "412 UpdateConditionNotSatisfied"}, {operation: "delete", partition_key: "510000", row_key: "510000", error: "409"}]}}/>
        </MemoryRouter>
    );

    expect(screen.getByText(/non è stata completata/)).toBeInTheDocument();
    expect(screen.getByText(/412 UpdateConditionNotSatisfied/)).toBeInTheDocument();
    expect(screen.getByText(/510000/)).toBeInTheDocument();
    expect(screen.getByText(/4 non tentate/)).toBeInTheDocument();
    expect(screen.getByRole("link", {name: /backup/i})).toHaveAttribute("href", "/bin-table/backups");
});

test("the finding list shows code, row and message and nothing when empty", () => {
    const {container, rerender} = render(<FindingList title="Avvisi" severity="warning" findings={[{code: "ADD-W02", row: 4, message: "overlap"}]}/>);
    expect(screen.getByText("ADD-W02")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("overlap")).toBeInTheDocument();

    rerender(<FindingList title="Avvisi" severity="warning" findings={[]}/>);
    expect(container).toBeEmptyDOMElement();
});

test("the finding lists are plain scrollable lists of the same height, with no colored alert", () => {
    const {container} = render(
        <>
            <FindingList title="Errori bloccanti" severity="error" findings={[{code: "ADD-E08", row: 2, message: "too short"}]}/>
            <FindingList title="Avvisi" severity="warning" findings={[{code: "ADD-W01", row: 3, message: "category"}]}/>
        </>
    );

    expect(container.querySelector(".alert")).toBeNull();
    const lists = screen.getAllByTestId("finding-list");
    expect(lists).toHaveLength(2);
    lists.forEach((list) => {
        expect(list).toHaveStyle("overflow-y: auto");
        expect(list).toHaveStyle("height: 14rem");
    });
});

test("the question mark above a list opens the meaning of the codes of that list", () => {
    render(<FindingList title="Errori bloccanti" severity="error" findings={[{code: "ADD-E08", row: 2, message: "too short"}]}/>);

    fireEvent.click(screen.getByLabelText("Significato dei codici"));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("ADD-E08");
    expect(dialog).toHaveTextContent("19 caratteri");
    expect(dialog).toHaveTextContent("ADD-W02");
    // only the family of the codes in the list
    expect(dialog).not.toHaveTextContent("MIG-E01");
});

test("a list with codes of two families explains both", () => {
    render(<FindingList title="Avvisi" severity="warning" findings={[{code: "ADD-W01", row: 1, message: "x"}, {code: "ROW-W03", row: 2, message: "y"}]}/>);

    fireEvent.click(screen.getByLabelText("Significato dei codici"));

    expect(screen.getByRole("dialog")).toHaveTextContent("ADD-W01");
    expect(screen.getByRole("dialog")).toHaveTextContent("ROW-W03");
});

test("the legend tells blocking errors from warnings and closes", async () => {
    render(<CodeLegend families={["MIG"]}/>);
    fireEvent.click(screen.getByLabelText("Significato dei codici"));

    const row = screen.getByText("MIG-E03").closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("Errore bloccante");
    expect((screen.getByText("MIG-W01").closest("tr") as HTMLElement)).toHaveTextContent("Avviso");

    fireEvent.click(screen.getByText("Chiudi"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("every family of the catalog has errors and warnings with a description", () => {
    expect([...Object.keys(CHECK_FAMILIES)].sort()).toEqual(["ADD", "MIG", "ROW", "RST"]);
    Object.values(CHECK_FAMILIES).flatMap((family) => family.checks).forEach((check) => {
        expect(check.description.length).toBeGreaterThan(10);
        expect(check.code).toMatch(/^[A-Z]{3}-[EW][0-9]{2}$/);
    });
});

test("the backup shows its file name without the folder, which is the name of the table", () => {
    render(<ApplyResultPanel result={{...result, backup: {...backup, blob_name: "pagopadweuafmsaissuerrangetable/20261209T101451Z_add.csv"}}}/>);

    expect(screen.getByText("20261209T101451Z_add.csv")).toBeInTheDocument();
    expect(screen.queryByText(/weuafm/)).toBeNull();
});


test("the findings are a table with code, row and description columns", () => {
    render(<FindingList title="Errori bloccanti" severity="error" findings={[
        {code: "ADD-E08", row: 2, message: "too short"},
        {code: "ADD-E02", message: "missing column"}
    ]}/>);

    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Codice", "Riga", "Descrizione"]);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("ADD-E082too short");
    // a finding that is not tied to a row shows a dash
    expect(rows[1]).toHaveTextContent("ADD-E02—missing column");
});

test("the row column is named after what the row counts", () => {
    render(<FindingList title="Errori bloccanti" severity="error" rowLabel="operazione" findings={[{code: "ROW-E02", row: 1, message: "x"}]}/>);

    expect(screen.getByRole("columnheader", {name: "Operazione"})).toBeInTheDocument();
});

test("errors get the stop sign and warnings the warning triangle in their heading", () => {
    const {rerender} = render(<FindingList title="Errori bloccanti" severity="error" findings={[{code: "ADD-E08", row: 2, message: "x"}]}/>);
    expect(screen.getByTestId("icon-stop")).toBeInTheDocument();
    expect(screen.queryByTestId("icon-warning")).toBeNull();

    rerender(<FindingList title="Avvisi" severity="warning" findings={[{code: "ADD-W01", row: 2, message: "x"}]}/>);
    expect(screen.getByTestId("icon-warning")).toBeInTheDocument();
    expect(screen.queryByTestId("icon-stop")).toBeNull();
});

const overlap = (row: number): OverlapDto => ({
    row, bin: "516303", padded_bin: "51630300", abi: "32875", low_range: "5163030000000000000", high_range: "5163039999999999999",
    conflicts: [{source: SourceEnum.table, partition_key: "516303", abi: "01030", low_range: "5163030000000000000", high_range: "5163039999999999999"}]
});

test("an overlap that has a blocking error is marked with the stop sign, one that only warns with the triangle", () => {
    render(<OverlapList source="file" overlaps={[overlap(16), overlap(44)]} errors={[{code: "ADD-E12", row: 16, message: "inside"}]}/>);

    const cards = screen.getAllByTestId("overlap-card");
    expect(within(cards[0]).getByTestId("icon-stop")).toBeInTheDocument();
    expect(within(cards[1]).getByTestId("icon-warning")).toBeInTheDocument();
    // one blocking overlap is enough for the heading of the section
    expect(within(screen.getByTestId("overlap-heading")).getByTestId("icon-stop")).toBeInTheDocument();
});

test("when no overlap blocks, the heading of the section has the warning triangle", () => {
    render(<OverlapList source="file" overlaps={[overlap(44)]} errors={[{code: "ADD-E08", row: 44, message: "another error of the same row"}]}/>);

    expect(within(screen.getByTestId("overlap-heading")).getByTestId("icon-warning")).toBeInTheDocument();
    expect(within(screen.getByTestId("overlap-heading")).queryByTestId("icon-stop")).toBeNull();
});
