import React, {useState} from "react";
import {Alert, Breadcrumb, Button, Card, Form, Table} from "react-bootstrap";
import {FaFileDownload, FaSearch} from "react-icons/fa";
import {useMsal} from "@azure/msal-react";
import {AddAnalysis} from "../../../generated/api/AddAnalysis";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import OverlapList from "../../components/OverlapList";
import {analyzeAdd, applyAdd, downloadAddReport, errorMessage, isConflict} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";
import {notifyApplied, notifyError} from "../../util/notify";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import FindingList from "../../components/FindingList";

/** What the confirmation tells the user is about to happen. */
const applySummary = (analysis: AddAnalysis): string => {
    const deletions = analysis.update ? `, ${analysis.to_delete.length} da eliminare` : "";
    return `${analysis.to_insert.length} righe da inserire${deletions}.`;
};

/** The report is the evidence of what the PSP has to fix: it exists only when the analysis found something. */
function ReportButton({analysis, onClick}: {readonly analysis: AddAnalysis; readonly onClick: () => void}): React.ReactElement | null {
    const found = analysis.errors.length + analysis.warnings.length + analysis.overlaps.length > 0;
    return found ? (
        <Button className="mb-3 ml-2" variant="outline-primary" onClick={onClick}>
            <FaFileDownload/> Scarica report
        </Button>
    ) : null;
}

const STALE_ANALYSIS = "La tabella è cambiata dopo l'analisi: rianalizza il file prima di applicare.";

/**
 * Upload a PSP Excel, see what "add" would do (dry-run) and, once the analysis is accepted, apply it
 * after a confirmation. The server stores a backup before writing.
 */
export default function BinTableAdd(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const [file, setFile] = useState<File | undefined>();
    const [update, setUpdate] = useState(false);
    const [busy, setBusy] = useState(false);
    const [analysis, setAnalysis] = useState<AddAnalysis | undefined>();
    const [confirming, setConfirming] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<ApplyResult | undefined>();

    // The analysis belongs to one file and one mode: changing either makes it stale.
    const discardAnalysis = () => {
        setAnalysis(undefined);
        setResult(undefined);
    };

    const onApply = async (label: string) => {
        if (!file || !analysis?.fingerprint) {
            return;
        }
        setApplying(true);
        try {
            const outcome = await applyAdd(instance, accounts[0], file, update, analysis.fingerprint, label);
            setResult(outcome);
            notifyApplied(outcome);
        } catch (err) {
            notifyError(isConflict(err) ? STALE_ANALYSIS : errorMessage(err));
        } finally {
            setApplying(false);
            setConfirming(false);
        }
    };

    const onAnalyze = async () => {
        if (!file) {
            return;
        }
        setBusy(true);
        discardAnalysis();
        try {
            setAnalysis(await analyzeAdd(instance, accounts[0], file, update));
        } catch (err) {
            notifyError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const onReport = async () => {
        if (!file) {
            return;
        }
        try {
            await downloadAddReport(instance, accounts[0], file, update);
        } catch (err) {
            notifyError(errorMessage(err));
        }
    };

    return (
        <div className="container-fluid bin-table-add">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item active>Carica File</Breadcrumb.Item>
            </Breadcrumb>
            <h2>Carica File</h2>
            <p>
                Prima si analizza il file (dry-run, non viene scritto nulla); se è accettato lo si può applicare.
                Prima di scrivere viene salvato un backup della tabella e il file non viene conservato.
            </p>

            <Card className="mb-3">
                <Card.Body>
                    <Form.Group>
                        <Form.File
                            id="bin-table-file"
                            label="File Excel (.xlsx)"
                            accept=".xlsx"
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                                setFile(event.target.files?.[0]);
                                discardAnalysis();
                            }}
                        />
                    </Form.Group>
                    <Form.Check
                        type="checkbox"
                        id="bin-table-update"
                        label="Sostituisci tutte le righe degli ABI presenti nel file (update)"
                        checked={update}
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                            setUpdate(event.target.checked);
                            discardAnalysis();
                        }}
                    />
                    <Button className="mt-3" disabled={!file || busy} onClick={onAnalyze}>
                        {busy ? "Analisi in corso..." : <>Analizza <FaSearch/></>}
                    </Button>
                </Card.Body>
            </Card>


            {analysis && (
                <div data-testid="analysis">
                    {analysis.accepted
                        ? <Alert variant="success">File accettato: {analysis.to_insert.length} righe da inserire
                            {analysis.update && `, ${analysis.to_delete.length} da eliminare (ABI sostituiti: ${analysis.abis_replaced.join(", ") || "nessuno"})`}</Alert>
                        : <Alert variant="danger"><strong>File rifiutato</strong>: nessuna riga verrebbe scritta</Alert>}

                    {!writable && <ReadOnlyNotice/>}
                    <Button className="mb-3" title={writable ? undefined : READ_ONLY_HINT} disabled={!writable || !analysis.accepted || !analysis.fingerprint || applying || result !== undefined} onClick={() => setConfirming(true)}>
                        Applica
                    </Button>
                    <ReportButton analysis={analysis} onClick={onReport}/>
                    {result && <ApplyResultPanel result={result}/>}

                    <FindingList title="Errori bloccanti" severity="error" findings={analysis.errors}/>
                    {analysis.overlaps.length > 0 && <OverlapList errors={analysis.errors} overlaps={analysis.overlaps} source="file"/>}
                    <FindingList title="Avvisi" severity="warning" findings={analysis.warnings}/>

                    {analysis.accepted && analysis.to_insert.length > 0 && (
                        <div style={{maxHeight: "24rem", overflowY: "auto"}} data-testid="insert-list">
                        <Table size="sm" responsive>
                            <thead className="bg-white" style={{position: "sticky", top: 0}}><tr><th>Riga file</th><th>BIN</th><th>ABI</th><th>Low range</th><th>High range</th></tr></thead>
                            <tbody>
                            {analysis.to_insert.map((row: any, index) => (
                                <tr key={index}>
                                    <td>{analysis.insert_rows[index]}</td>
                                    <td>{row.PartitionKey}</td><td>{row.ABI}</td>
                                    <td>{row.LOW_RANGE}</td><td>{row.HIGH_RANGE}</td>
                                </tr>
                            ))}
                            </tbody>
                        </Table>
                        </div>
                    )}
                </div>
            )}

            {analysis && (
                <ConfirmApplyModal
                    show={confirming}
                    summary={applySummary(analysis)}
                    busy={applying}
                    onConfirm={onApply}
                    onCancel={() => setConfirming(false)}
                />
            )}
        </div>
    );
}
