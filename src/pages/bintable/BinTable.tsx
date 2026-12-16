import React, {useCallback, useEffect, useRef, useState} from "react";
import {Alert, Breadcrumb, Button, Form, Table} from "react-bootstrap";
import {useMsal} from "@azure/msal-react";
import {Link} from "react-router-dom";
import Paginator from "../../components/Paginator";
import {BinTableRowsPage, errorMessage, fetchRows, RowFilters} from "../../util/binTableApi";

const PAGE_SIZE = 50;
const NO_FILTERS: RowFilters = {bin: "", abi: "", circuit: ""};
/** Quiet time after the last keystroke before the filters are sent to the server. */
const FILTER_DEBOUNCE_MS = 400;

/** Read-only view of the BIN table of this environment, with filters and pagination. */
export default function BinTable(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const [rows, setRows] = useState<BinTableRowsPage | undefined>();
    const [filters, setFilters] = useState<RowFilters>(NO_FILTERS);
    const [error, setError] = useState<string>("");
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
                <div>
                    <Link to="/bin-table/backups" className="btn btn-outline-secondary mr-2">Backup</Link>
                    <Link to="/bin-table/migrate" className="btn btn-outline-primary mr-2">Migrate ABI</Link>
                    <Link to="/bin-table/add" className="btn btn-primary">Aggiungi file PSP</Link>
                </div>
            </div>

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
                    <th>BIN</th><th>ABI</th><th>Circuito</th><th>Low range</th><th>High range</th><th>Categoria</th>
                </tr>
                </thead>
                <tbody>
                {rows?.rows.map((row, index) => (
                    <tr key={`${row.PartitionKey}-${row.RowKey}-${index}`}>
                        <td>{row.PartitionKey}</td>
                        <td>{row.ABI}</td>
                        <td>{row.CIRCUIT}</td>
                        <td><code>{row.LOW_RANGE}</code></td>
                        <td><code>{row.HIGH_RANGE}</code></td>
                        <td>{row.PRODUCT_CATEGORY}</td>
                    </tr>
                ))}
                </tbody>
            </Table>
            {rows && rows.rows.length === 0 && <p className="text-muted">Nessuna riga trovata</p>}
            {rows && <Paginator pageInfo={rows.page_info} onPageChanged={(page: number) => load(filters, page)}/>}
        </div>
    );
}
