import React from "react";
import {fireEvent, render, screen} from "@testing-library/react";
import RowEditModal from "../components/RowEditModal";

/**
 * @jest-environment jsdom
 */

const stored = {
    PartitionKey: "402360", RowKey: "402360", ABI: "36081", ISSUER_ID: "36081", CIRCUIT: "VISA",
    LOW_RANGE: "4023600000000000000", HIGH_RANGE: "4023609999999999999", PRODUCT_CATEGORY: "D", PRODUCT_TYPE: "", PRODUCT_CODE: ""
};

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), {target: {value}});

test("editing shows the key as read-only and cannot be saved until something changes", () => {
    render(<RowEditModal show mode="edit" stored={stored} onSave={jest.fn()} onCancel={jest.fn()}/>);

    expect(screen.getByLabelText("BIN (chiave)")).toBeDisabled();
    expect(screen.getByLabelText("BIN (chiave)")).toHaveValue("402360");
    expect(screen.getByText("Aggiungi alle modifiche")).toBeDisabled();
});

test("only the changed columns are put in the update", () => {
    const onSave = jest.fn();
    render(<RowEditModal show mode="edit" stored={stored} onSave={onSave} onCancel={jest.fn()}/>);

    type("Circuito", "MASTERCARD");
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(onSave).toHaveBeenCalledWith({kind: "update", partition_key: "402360", row_key: "402360", values: {CIRCUIT: "MASTERCARD"}});
});

test("changing the ABI moves the issuer id too when they were the same", () => {
    const onSave = jest.fn();
    render(<RowEditModal show mode="edit" stored={stored} onSave={onSave} onCancel={jest.fn()}/>);

    type("ABI", "09999");
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({values: {ABI: "09999", ISSUER_ID: "09999"}}));
});

test("an issuer id that was already different is left alone", () => {
    const onSave = jest.fn();
    render(<RowEditModal show mode="edit" stored={{...stored, ISSUER_ID: "00001"}} onSave={onSave} onCancel={jest.fn()}/>);

    type("ABI", "09999");
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({values: {ABI: "09999"}}));
});

test("a pending change is shown again when the row is edited a second time", () => {
    render(<RowEditModal show mode="edit" stored={stored} pending={{CIRCUIT: "MASTERCARD"}} onSave={jest.fn()} onCancel={jest.fn()}/>);

    expect(screen.getByLabelText("Circuito")).toHaveValue("MASTERCARD");
    expect(screen.getByText("Aggiungi alle modifiche")).not.toBeDisabled();
});

test("a category that is not one of P, C, D, R (legacy row) is still shown", () => {
    render(<RowEditModal show mode="edit" stored={{...stored, PRODUCT_CATEGORY: "X"}} onSave={jest.fn()} onCancel={jest.fn()}/>);

    expect(screen.getByLabelText("Categoria")).toHaveValue("X");
});

test("a new row needs a BIN and an ABI", () => {
    render(<RowEditModal show mode="new" onSave={jest.fn()} onCancel={jest.fn()}/>);
    expect(screen.getByText("Aggiungi alle modifiche")).toBeDisabled();

    type("BIN", "535500");
    expect(screen.getByText("Aggiungi alle modifiche")).toBeDisabled();
    type("ABI", "03069");
    expect(screen.getByText("Aggiungi alle modifiche")).not.toBeDisabled();
});

test("a new row with empty ranges gets the whole BIN range, padded to 19 digits", () => {
    const onSave = jest.fn();
    render(<RowEditModal show mode="new" onSave={onSave} onCancel={jest.fn()}/>);

    type("BIN", "535500");
    type("ABI", "03069");
    type("Circuito", "MASTERCARD");
    type("Categoria", "C");
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(onSave).toHaveBeenCalledWith({
        kind: "insert",
        values: {BIN: "535500", ABI: "03069", CIRCUIT: "MASTERCARD", LOW_RANGE: "5355000000000000000", HIGH_RANGE: "5355009999999999999", PRODUCT_CATEGORY: "C"}
    });
});

test("ranges typed by the user are sent as they are", () => {
    const onSave = jest.fn();
    render(<RowEditModal show mode="new" onSave={onSave} onCancel={jest.fn()}/>);

    type("BIN", "535500");
    type("ABI", "03069");
    type("Low range", "5355001000000000000");
    type("High range", "5355005999999999999");
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({values: expect.objectContaining({LOW_RANGE: "5355001000000000000", HIGH_RANGE: "5355005999999999999"})}));
});

test("cancel closes without saving", () => {
    const onSave = jest.fn();
    const onCancel = jest.fn();
    render(<RowEditModal show mode="new" onSave={onSave} onCancel={onCancel}/>);

    fireEvent.click(screen.getByText("Annulla"));

    expect(onCancel).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
});
