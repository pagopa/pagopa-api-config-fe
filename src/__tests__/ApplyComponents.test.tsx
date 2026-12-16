import React from "react";
import {fireEvent, render, screen} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import ConfirmApplyModal from "../components/ConfirmApplyModal";
import ApplyResultPanel from "../components/ApplyResultPanel";
import FindingList from "../components/FindingList";

/**
 * @jest-environment jsdom
 */

const info = {environment: "PROD", table_name: "pagopapweuafmsaissuerrangetable", storage_account: "pagopapafm"};
const backup = {blob_name: "t/20261209T101451Z_add.csv", created_utc: "2026-12-09T10:14:51Z", label: "", operation: "add", source_file: "psp.xlsx", row_count: 2300};
const result = {applied: true, completed: true, verified: true, written: 3, failed: 0, not_attempted: 0, failures: [], warnings: [], backup};

test("the modal names the environment and the table and sends the label on confirm", () => {
    const onConfirm = jest.fn();
    render(<ConfirmApplyModal show info={info} summary="3 righe da inserire" busy={false} onConfirm={onConfirm} onCancel={jest.fn()}/>);

    expect(screen.getByText(/PROD/)).toBeInTheDocument();
    expect(screen.getByText(/pagopapweuafmsaissuerrangetable/)).toBeInTheDocument();
    expect(screen.getByText("3 righe da inserire")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Etichetta del backup"), {target: {value: "dopo la richiesta PSP"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    expect(onConfirm).toHaveBeenCalledWith("dopo la richiesta PSP");
});

test("the modal can be cancelled, but neither confirmed nor cancelled while busy", () => {
    const onCancel = jest.fn();
    const {unmount} = render(<ConfirmApplyModal show info={info} summary="x" busy={false} onConfirm={jest.fn()} onCancel={onCancel}/>);
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalled();
    unmount();

    render(<ConfirmApplyModal show info={info} summary="x" busy onConfirm={jest.fn()} onCancel={onCancel}/>);
    expect(screen.getByText(/Applicazione in corso/)).toBeDisabled();
    expect(screen.getByText("Annulla")).toBeDisabled();
});

test("the modal limits the label to 200 characters", () => {
    render(<ConfirmApplyModal show info={info} summary="x" busy={false} onConfirm={jest.fn()} onCancel={jest.fn()}/>);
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
    const {container, rerender} = render(<FindingList title="Avvisi" variant="warning" findings={[{code: "ADD-W02", row: 4, message: "overlap"}]}/>);
    expect(screen.getByText("ADD-W02")).toBeInTheDocument();
    expect(screen.getByText(/riga 4/)).toBeInTheDocument();

    rerender(<FindingList title="Avvisi" variant="warning" findings={[]}/>);
    expect(container).toBeEmptyDOMElement();
});
