import React, {useCallback, useEffect, useRef, useState} from "react";
import {Alert, Badge, Breadcrumb, Button, Form, OverlayTrigger, Table, Tooltip} from "react-bootstrap";
import {useMsal} from "@azure/msal-react";
import {FaEdit, FaPlus, FaTrash} from "react-icons/fa";
import {Link} from "react-router-dom";
import Paginator from "../../components/Paginator";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import RowEditModal from "../../components/RowEditModal";
import {BinRow, BinTableRowsPage, errorMessage, fetchRows, RowFilters} from "../../util/binTableApi";
import {useChangeBasket} from "../../util/ChangeBasket";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";

const PAGE_SIZE = 20;
const NO_FILTERS: RowFilters = {bin: "", abi: "", circuit: ""};
/** Quiet time after the last keystroke before the filters are sent to the server. */
const FILTER_DEBOUNCE_MS = 400;

/** What the user is editing: an existing row, a new one, or nothing. */
type Editing = {readonly mode: "edit"; readonly row: BinRow} | {readonly mode: "new"} | undefined;

const PENDING_LABEL: Readonly<Record<string, string>> = {
    update: "modifica in coda",
    delete: "eliminazione in coda",
    insert: "inserimento in coda"
};

interface RowActionsProps {
    readonly index: number;
    readonly writable: boolean;
    readonly onEdit: () => void;
    readonly onDelete: () => void;
}

/** Edit and delete icons of a row; for a user who cannot write they stay visible but do nothing. */
function RowActions({index, writable, onEdit, onDelete}: RowActionsProps): React.ReactElement {
    const iconClass = writable ? "mr-3" : "mr-3 text-muted";
    return (
        <>
            <OverlayTrigger placement="top" overlay={<Tooltip id={`tooltip-edit-${index}`}>{writable ? "Modifica" : READ_ONLY_HINT}</Tooltip>}>
                <FaEdit role="button" aria-label="Modifica" aria-disabled={!writable} className={iconClass}
                        onClick={writable ? onEdit : undefined}/>
            </OverlayTrigger>
            <OverlayTrigger placement="top" overlay={<Tooltip id={`tooltip-delete-${index}`}>{writable ? "Elimina" : READ_ONLY_HINT}</Tooltip>}>
                <FaTrash role="button" aria-label="Elimina" aria-disabled={!writable} className={iconClass}
                         onClick={writable ? onDelete : undefined}/>
            </OverlayTrigger>
        </>
    );
}

/**
 * The BIN table of this environment, with filters and pagination. Edits and deletes of single rows are
 * not written here: they go to the basket of the changes, which is analyzed and applied on its own page.
 */
export default function BinTable(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const [rows, setRows] = useState<BinTableRowsPage | undefined>();
    const [filters, setFilters] = useState<RowFilters>(NO_FILTERS);
    const [error, setError] = useState<string>("");
    const [editing, setEditing] = useState<Editing>();
    const basket = useChangeBasket();
    // Only the answer of the latest request may update the table: a slow, older answer must not overwrite it.
    const latestRequest = useRef(0);
    const firstLoad = useRef(true);

    const load = useCallback(async (applied: RowFilters, page: number) => {
        // eslint-disable-next-line functional/immutable-data
        const requestId = ++latestRequest.current;
        try {
            const result = await fetchRows(instance, accounts[0], applied, page, PAGE_SIZE);
            if (requestId === latestRequest.current) {
                setError("");
                setRows(result);
            }
        } catch (err) {
            if (requestId === latestRequest.current) {
                setError(errorMessage(err));
            }
        }
    }, [instance, accounts]);

    // Filters are applied while the user types: every change restarts a timer and only the
    // last one, after a pause in typing, triggers the request. The very first load is immediate.
    useEffect(() => {
        const delay = firstLoad.current ? 0 : FILTER_DEBOUNCE_MS;
        // eslint-disable-next-line functional/immutable-data
        firstLoad.current = false;
        const timer = setTimeout(() => void load(filters, 0), delay);
        return () => clearTimeout(timer);
    }, [filters, load]);

    const setFilter = (name: keyof RowFilters) => (event: React.ChangeEvent<HTMLInputElement>) =>
        setFilters({...filters, [name]: event.target.value});

    return (
        <div className="container-fluid bin-table">
            <Breadcrumb>
                <Breadcrumb.Item active>BIN Table</Breadcrumb.Item>
            </Breadcrumb>

            <div className="d-flex justify-content-between align-items-center">
                <h2>BIN Table</h2>
                <div data-testid="bin-table-actions">
                    <Link to="/bin-table/add" className="btn btn-primary mr-1">Carica File</Link>
                    <Link to="/bin-table/migrate" className="btn btn-primary mr-1">Migrate ABI</Link>
                    <Link to="/bin-table/backups" className="btn btn-primary mr-1">Backup</Link>
                    <Button className="mr-1" disabled={!writable} title={writable ? undefined : READ_ONLY_HINT}
                            onClick={() => setEditing({mode: "new"})}>Nuova Riga <FaPlus/></Button>
                    <Link to="/bin-table/changes" className="btn btn-primary">Modifiche ({basket.operations.length})</Link>
                </div>
            </div>

            {!writable && <ReadOnlyNotice/>}

            {error && <Alert variant="danger" data-testid="bin-table-error">{error}</Alert>}

            <Form inline className="mb-3" onSubmit={(event: React.FormEvent) => event.preventDefault()}>
                <Form.Control className="mr-2" placeholder="BIN (inizia con)" aria-label="BIN" value={filters.bin} onChange={setFilter("bin")}/>
                <Form.Control className="mr-2" placeholder="ABI (inizia con)" aria-label="ABI" value={filters.abi} onChange={setFilter("abi")}/>
                <Form.Control className="mr-2" placeholder="Circuito (contiene)" aria-label="Circuito" value={filters.circuit} onChange={setFilter("circuit")}/>
                <Button variant="outline-secondary" onClick={() => setFilters(NO_FILTERS)}>Azzera</Button>
            </Form>

            <Table hover responsive size="sm">
                <thead>
                <tr>
                    <th>BIN</th><th>ABI</th><th>Circuito</th><th>Low range</th><th>High range</th><th>Categoria</th><th/>
                </tr>
                </thead>
                <tbody>
                {rows?.rows.map((row, index) => {
                    const pending = basket.find(row.PartitionKey ?? "", row.RowKey ?? "");
                    return (
                    <tr key={`${row.PartitionKey}-${row.RowKey}-${index}`}>
                        <td>{row.PartitionKey} {pending && <Badge variant="warning">{PENDING_LABEL[pending.kind]}</Badge>}</td>
                        <td>{row.ABI}</td>
                        <td>{row.CIRCUIT}</td>
                        <td>{row.LOW_RANGE}</td>
                        <td>{row.HIGH_RANGE}</td>
                        <td>{row.PRODUCT_CATEGORY}</td>
                        <td className="text-right text-nowrap">
                            <RowActions index={index} writable={writable}
                                        onEdit={() => setEditing({mode: "edit", row})}
                                        onDelete={() => basket.add({kind: "delete", partition_key: row.PartitionKey ?? "", row_key: row.RowKey ?? ""})}/>
                        </td>
                    </tr>
                    );
                })}
                </tbody>
            </Table>
            {rows && rows.rows.length === 0 && <p className="text-muted">Nessuna riga trovata</p>}
            {editing && (
                <RowEditModal
                    key={editing.mode === "edit" ? `${editing.row.PartitionKey}/${editing.row.RowKey}` : "new"}
                    show
                    mode={editing.mode}
                    stored={editing.mode === "edit" ? editing.row : undefined}
                    pending={editing.mode === "edit" ? basket.find(editing.row.PartitionKey ?? "", editing.row.RowKey ?? "")?.values : undefined}
                    onSave={(operation) => {
                        basket.add(operation);
                        setEditing(undefined);
                    }}
                    onCancel={() => setEditing(undefined)}
                />
            )}
            {rows && <Paginator pageInfo={rows.page_info} onPageChanged={(page: number) => load(filters, page)}/>}
        </div>
    );
}
