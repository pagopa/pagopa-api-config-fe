import React, {useState} from "react";
import {Button, Form, Modal} from "react-bootstrap";
import {BinRow, ChangeOperation} from "../util/binTableApi";

type Values = Readonly<Record<string, string>>;

/** Columns of an existing row that can be edited; the keys never change (delete the row and insert a new one). */
const EDITABLE: ReadonlyArray<{readonly column: string; readonly label: string}> = [
    {column: "ABI", label: "ABI"},
    {column: "ISSUER_ID", label: "Issuer ID"},
    {column: "CIRCUIT", label: "Circuito"},
    {column: "LOW_RANGE", label: "Low range"},
    {column: "HIGH_RANGE", label: "High range"},
    {column: "PRODUCT_CATEGORY", label: "Categoria"},
    {column: "PRODUCT_TYPE", label: "Product type"},
    {column: "PRODUCT_CODE", label: "Product code"}
];

const NEW_COLUMNS = EDITABLE.filter(({column}) => column !== "ISSUER_ID");

const CATEGORIES = [
    {code: "P", label: "P - Prepagata"},
    {code: "C", label: "C - Credito"},
    {code: "D", label: "D - Debito"},
    {code: "R", label: "R - Revolving"}
];

const RANGE_LENGTH = 19;
const DIGITS = /^[0-9]{1,19}$/;

/** A new row without explicit ranges covers the whole BIN: 0 and 9 padding up to 19 digits, as the PSP files do. */
const wholeBin = (bin: string, filler: "0" | "9"): string => (DIGITS.test(bin) ? bin.padEnd(RANGE_LENGTH, filler) : "");

const nonEmpty = (values: Values): Values =>
    Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));

/**
 * Form of a manual change: edit of an existing row (only the changed columns are sent) or a new row.
 * Nothing is written here: the operation goes to the basket and is analyzed and applied from the changes page.
 */
export default function RowEditModal({show, mode, stored, pending, onSave, onCancel}: {
    readonly show: boolean;
    readonly mode: "edit" | "new";
    /** The row as it is in the table (edit only). */
    readonly stored?: BinRow;
    /** Values of a change already in the basket for this row, shown again when it is edited a second time. */
    readonly pending?: Values;
    readonly onSave: (operation: ChangeOperation) => void;
    readonly onCancel: () => void;
}): React.ReactElement {
    const editing = mode === "edit" && stored !== undefined;
    const current = (column: string): string => stored?.[column] ?? "";
    const [form, setForm] = useState<Values>(() => ({
        ...Object.fromEntries((editing ? EDITABLE : NEW_COLUMNS).map(({column}) => [column, current(column)])),
        ...(editing ? pending : {})
    }));
    const [bin, setBin] = useState("");
    const set = (column: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setForm({...form, [column]: event.target.value});

    /** Columns whose value differs from the stored row. */
    const changed = (): Values => {
        const diff = Object.fromEntries(EDITABLE.map(({column}) => column).filter((column) => (form[column] ?? "") !== current(column)).map((column) => [column, form[column] ?? ""]));
        // add stores ISSUER_ID equal to the ABI: moving the ABI moves it too, unless it was already different or edited.
        const issuerFollowsAbi = "ABI" in diff && !("ISSUER_ID" in diff) && current("ISSUER_ID") === current("ABI");
        return issuerFollowsAbi ? {...diff, ISSUER_ID: diff.ABI} : diff;
    };

    const canSave = editing ? Object.keys(changed()).length > 0 : bin.trim() !== "" && (form.ABI ?? "").trim() !== "";

    const save = () => {
        if (editing) {
            onSave({kind: "update", partition_key: current("PartitionKey"), row_key: current("RowKey"), values: changed()});
            return;
        }
        const values = {
            BIN: bin.trim(),
            ...form,
            LOW_RANGE: form.LOW_RANGE || wholeBin(bin.trim(), "0"),
            HIGH_RANGE: form.HIGH_RANGE || wholeBin(bin.trim(), "9")
        };
        onSave({kind: "insert", values: nonEmpty(values)});
    };

    const field = ({column, label}: {readonly column: string; readonly label: string}) => {
        const id = `row-edit-${column}`;
        const isCategory = column === "PRODUCT_CATEGORY";
        const value = form[column] ?? "";
        return (
            <Form.Group controlId={id} key={column}>
                <Form.Label>{label}</Form.Label>
                {isCategory ? (
                    <Form.Control as="select" value={value} onChange={set(column)}>
                        <option value="">—</option>
                        {CATEGORIES.map(({code, label: text}) => <option key={code} value={code}>{text}</option>)}
                        {value !== "" && !CATEGORIES.some(({code}) => code === value) && <option value={value}>{value}</option>}
                    </Form.Control>
                ) : (
                    <Form.Control value={value} onChange={set(column)}
                                  placeholder={!editing && column.endsWith("_RANGE") ? "Vuoto = tutto il BIN, completato fino a 19 cifre" : undefined}/>
                )}
            </Form.Group>
        );
    };

    return (
        <Modal show={show} onHide={onCancel} centered>
            <Modal.Header closeButton>
                <Modal.Title>{editing ? "Modifica riga" : "Nuova riga"}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {editing ? (
                    <>
                        <Form.Group controlId="row-edit-key">
                            <Form.Label>BIN (chiave)</Form.Label>
                            <Form.Control value={current("PartitionKey")} disabled/>
                            <Form.Text className="text-muted">
                                RowKey <code>{current("RowKey")}</code>. La chiave non si cambia: elimina la riga e inseriscine una nuova.
                            </Form.Text>
                        </Form.Group>
                        {EDITABLE.map(field)}
                    </>
                ) : (
                    <>
                        <Form.Group controlId="row-edit-BIN">
                            <Form.Label>BIN</Form.Label>
                            <Form.Control value={bin} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setBin(event.target.value)}/>
                        </Form.Group>
                        {NEW_COLUMNS.map(field)}
                    </>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onCancel}>Annulla</Button>
                <Button disabled={!canSave} onClick={save}>Aggiungi alle modifiche</Button>
            </Modal.Footer>
        </Modal>
    );
}
