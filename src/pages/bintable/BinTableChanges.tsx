import React, {useState} from "react";
import {Alert, Badge, Breadcrumb, Button, Card, Table} from "react-bootstrap";
import {FaSearch} from "react-icons/fa";
import {useMsal} from "@azure/msal-react";
import {Link} from "react-router-dom";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import {ChangeSetAnalysis} from "../../../generated/api/ChangeSetAnalysis";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import FindingList from "../../components/FindingList";
import OverlapList from "../../components/OverlapList";
import RowRef from "../../components/RowRef";
import {analyzeChanges, applyChanges, ChangeOperation, errorMessage, isConflict} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";
import {useChangeBasket} from "../../util/ChangeBasket";

const STALE_ANALYSIS = "La tabella è cambiata dopo l'analisi: rianalizza le modifiche prima di applicare.";

type Cells = Readonly<Record<string, string | undefined>>;

const KIND_LABEL: Readonly<Record<string, {readonly text: string; readonly variant: string}>> = {
    insert: {text: "inserimento", variant: "success"},
    update: {text: "modifica", variant: "primary"},
    delete: {text: "eliminazione", variant: "danger"}
};

const keyOf = (operation: ChangeOperation): string =>
    operation.kind === "insert"
        ? `BIN ${operation.values?.BIN ?? ""} · ABI ${operation.values?.ABI ?? ""}`
        : `${operation.partition_key}/${operation.row_key}`;

/** What the user reads for one change: the columns that differ for an update, the whole row otherwise. */
const ChangeDetail = ({change}: {readonly change: ChangeSetAnalysis["changes"][number]}) => {
    const before = (change.before ?? {}) as Cells;
    const after = (change.after ?? {}) as Cells;
    if (change.kind === "update") {
        const columns = Object.keys(after).filter((column) => (before[column] ?? "") !== (after[column] ?? ""));
        return (
            <ul className="mb-0 pl-3">
                {columns.map((column) => (
                    <li key={column}><strong>{column}</strong>: {before[column] || "(vuoto)"} → <strong>{after[column] || "(vuoto)"}</strong></li>
                ))}
            </ul>
        );
    }
    const row = change.kind === "insert" ? after : before;
    return <RowRef abi={row.ABI} partitionKey={row.PartitionKey} rowKey={row.RowKey} low={row.LOW_RANGE} high={row.HIGH_RANGE}/>;
};

const summaryOf = (operations: ReadonlyArray<ChangeOperation>): string => {
    const count = (kind: string) => operations.filter((operation) => operation.kind === kind).length;
    return `${operations.length} modifiche: ${count("insert")} inserimenti, ${count("update")} modifiche, ${count("delete")} eliminazioni.`;
};

/**
 * The basket of manual changes: review, analyze (dry-run) and apply after a confirmation. The analysis
 * belongs to the exact operations it was made for: changing the basket discards it.
 */
export default function BinTableChanges(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const basket = useChangeBasket();
    const [analysed, setAnalysed] = useState<{readonly analysis: ChangeSetAnalysis; readonly forOperations: ReadonlyArray<ChangeOperation>} | undefined>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<ApplyResult | undefined>();

    // The array of the basket changes at every edit, so a different array means a stale analysis.
    const analysis = analysed?.forOperations === basket.operations ? analysed.analysis : undefined;

    const onAnalyze = async () => {
        const operations = basket.operations;
        setBusy(true);
        setError("");
        setStale(false);
        setResult(undefined);
        try {
            setAnalysed({analysis: await analyzeChanges(instance, accounts[0], operations), forOperations: operations});
        } catch (err) {
            setAnalysed(undefined);
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const onApply = async (label: string) => {
        if (!analysis) {
            return;
        }
        setApplying(true);
        try {
            const outcome = await applyChanges(instance, accounts[0], basket.operations, analysis.fingerprint, label);
            setResult(outcome);
            setError("");
            if (outcome.completed) {
                basket.clear();
            }
        } catch (err) {
            setStale(isConflict(err));
            setError(isConflict(err) ? STALE_ANALYSIS : errorMessage(err));
        } finally {
            setApplying(false);
            setConfirming(false);
        }
    };

    return (
        <div className="container-fluid bin-table-changes">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item active>Modifiche</Breadcrumb.Item>
            </Breadcrumb>
            <h2>Modifiche manuali</h2>
            <p>
                Modifiche, eliminazioni e nuove righe raccolte dalla <Link to="/bin-table">tabella</Link>. Non è stato scritto nulla:
                prima si analizzano (dry-run), poi si applicano tutte insieme, oppure nessuna.
            </p>

            {basket.operations.length === 0 && <Alert variant="info">Nessuna modifica in coda.</Alert>}

            {basket.operations.length > 0 && (
                <Card className="mb-3">
                    <Card.Header className="d-flex justify-content-between align-items-center">
                        <strong>In coda ({basket.operations.length})</strong>
                        <Button size="sm" variant="outline-secondary" onClick={basket.clear}>Svuota</Button>
                    </Card.Header>
                    <div style={{maxHeight: "20rem", overflowY: "auto"}} data-testid="operation-list">
                        <Table size="sm" responsive>
                            <tbody>
                            {basket.operations.map((operation, index) => (
                                <tr key={`${operation.kind}-${keyOf(operation)}`}>
                                    <td>{index + 1}</td>
                                    <td><Badge variant={KIND_LABEL[operation.kind].variant}>{KIND_LABEL[operation.kind].text}</Badge></td>
                                    <td>{keyOf(operation)}</td>
                                    <td className="text-right">
                                        <Button size="sm" variant="link" onClick={() => basket.remove(index)}>Rimuovi</Button>
                                    </td>
                                </tr>
                            ))}
                            </tbody>
                        </Table>
                    </div>
                </Card>
            )}

            <Button className="mb-3" disabled={basket.operations.length === 0 || busy} onClick={onAnalyze}>
                {busy ? "Analisi in corso..." : <>Analizza <FaSearch/></>}
            </Button>

            {error && (
                <Alert variant="danger" data-testid="bin-table-changes-error">
                    {error}{" "}
                    {stale && <Button size="sm" variant="outline-danger" onClick={onAnalyze}>Rianalizza</Button>}
                </Alert>
            )}
            {result && <ApplyResultPanel result={result}/>}

            {analysis && (
                <div data-testid="analysis">
                    {analysis.accepted
                        ? <Alert variant="success">Modifiche accettate: {analysis.changes.length} da scrivere</Alert>
                        : <Alert variant="danger"><strong>Modifiche rifiutate</strong>: nessuna verrebbe scritta</Alert>}

                    {!writable && <ReadOnlyNotice/>}
                    <Button className="mb-3" title={writable ? undefined : READ_ONLY_HINT} disabled={!writable || !analysis.accepted || analysis.changes.length === 0 || applying || result !== undefined}
                            onClick={() => setConfirming(true)}>
                        Applica
                    </Button>

                    <FindingList title="Errori bloccanti" findings={analysis.errors} rowLabel="operazione"/>
                    <FindingList title="Avvisi" findings={analysis.warnings} rowLabel="operazione"/>
                    {analysis.overlaps.length > 0 && <OverlapList overlaps={analysis.overlaps} source="operation"/>}

                    {analysis.changes.length > 0 && (
                        <div style={{maxHeight: "24rem", overflowY: "auto"}} data-testid="change-list">
                            <Table size="sm" responsive>
                                <thead className="bg-white" style={{position: "sticky", top: 0}}><tr><th>Op.</th><th>Tipo</th><th>Prima → dopo</th></tr></thead>
                                <tbody>
                                {analysis.changes.map((change) => (
                                    <tr key={change.operation}>
                                        <td>{change.operation}</td>
                                        <td>{KIND_LABEL[change.kind]?.text ?? change.kind}</td>
                                        <td><ChangeDetail change={change}/></td>
                                    </tr>
                                ))}
                                </tbody>
                            </Table>
                        </div>
                    )}

                    <ConfirmApplyModal
                        show={confirming}
                        summary={summaryOf(basket.operations)}
                        busy={applying}
                        onConfirm={onApply}
                        onCancel={() => setConfirming(false)}
                    />
                </div>
            )}
        </div>
    );
}
