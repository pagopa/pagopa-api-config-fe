import React, {useState} from "react";
import {Alert, Badge, Breadcrumb, Button, Card, Form, Table} from "react-bootstrap";
import {useMsal} from "@azure/msal-react";
import {AddAnalysis} from "../../../generated/api/AddAnalysis";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import {OverlapDto} from "../../../generated/api/OverlapDto";
import RangeLanes, {Lane} from "../../components/RangeLanes";
import {compareDigits, DigitRange} from "../../util/rangeMath";
import {analyzeAdd, applyAdd, errorMessage, isConflict} from "../../util/binTableApi";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import FindingList from "../../components/FindingList";

const fileLane = (overlap: OverlapDto): Lane =>
    ({label: `File · riga ${overlap.row} · BIN ${overlap.bin} · ABI ${overlap.abi}`, low: overlap.low_range, high: overlap.high_range, kind: "file"});

const conflictLane = (conflict: OverlapDto["conflicts"][number]): Lane => ({
    label: conflict.source === "table"
        ? `Tabella · BIN ${conflict.partition_key ?? ""} · ABI ${conflict.abi ?? ""}`
        : `File · riga ${conflict.file_row ?? ""}`,
    low: conflict.low_range ?? "0",
    high: conflict.high_range ?? "0",
    kind: "conflict"
});

/** Part of the axis covered by both ranges (the ranges are known to overlap). */
const intersectionOf = (a: DigitRange, b: DigitRange): DigitRange => ({
    low: compareDigits(a.low, b.low) >= 0 ? a.low : b.low,
    high: compareDigits(a.high, b.high) <= 0 ? a.high : b.high
});

/** Every row of the file that collides, with one comparison per colliding row. */
const OverlapList = ({overlaps}: {overlaps: ReadonlyArray<OverlapDto>}) => (
    <Card className="mb-3">
        <Card.Header>
            <strong>Intervalli sovrapposti ({overlaps.length})</strong>
            <div className="small text-muted">
                Per ogni riga del file, le righe con cui si sovrappone. Le barre sono su una scala comune;
                la zona tratteggiata è la parte in conflitto.
            </div>
        </Card.Header>
        <Card.Body style={{maxHeight: "32rem", overflowY: "auto"}} data-testid="overlap-list">
            {overlaps.map((overlap) => (
                <div key={overlap.row} className="mb-4">
                    <h6>
                        Riga {overlap.row} del file <Badge variant="danger">{overlap.conflicts.length} {overlap.conflicts.length === 1 ? "conflitto" : "conflitti"}</Badge>
                    </h6>
                    {overlap.conflicts.map((conflict, index) => {
                        const own = fileLane(overlap);
                        const other = conflictLane(conflict);
                        return (
                            <div key={index} className="border rounded p-2 mb-2">
                                <RangeLanes lanes={[own, other]} conflictZone={intersectionOf(own, other)}/>
                            </div>
                        );
                    })}
                </div>
            ))}
        </Card.Body>
    </Card>
);

/** What the confirmation tells the user is about to happen. */
const applySummary = (analysis: AddAnalysis): string => {
    const deletions = analysis.update ? `, ${analysis.to_delete.length} da eliminare` : "";
    return `${analysis.to_insert.length} righe da inserire${deletions}.`;
};

const STALE_ANALYSIS = "La tabella è cambiata dopo l'analisi: rianalizza il file prima di applicare.";

/**
 * Upload a PSP Excel, see what "add" would do (dry-run) and, once the analysis is accepted, apply it
 * after a confirmation. The server stores a backup before writing.
 */
export default function BinTableAdd(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const [file, setFile] = useState<File | undefined>();
    const [update, setUpdate] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [analysis, setAnalysis] = useState<AddAnalysis | undefined>();
    const [confirming, setConfirming] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<ApplyResult | undefined>();

    // The analysis belongs to one file and one mode: changing either makes it stale.
    const discardAnalysis = () => {
        setAnalysis(undefined);
        setResult(undefined);
        setError("");
    };

    const onApply = async (label: string) => {
        if (!file || !analysis?.fingerprint) {
            return;
        }
        setApplying(true);
        try {
            setResult(await applyAdd(instance, accounts[0], file, update, analysis.fingerprint, label));
            setError("");
        } catch (err) {
            setError(isConflict(err) ? STALE_ANALYSIS : errorMessage(err));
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
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="container-fluid bin-table-add">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item active>Aggiungi file PSP</Breadcrumb.Item>
            </Breadcrumb>
            <h2>Aggiungi file PSP</h2>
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
                        {busy ? "Analisi in corso..." : "Analizza"}
                    </Button>
                </Card.Body>
            </Card>

            {error && <Alert variant="danger" data-testid="bin-table-add-error">{error}</Alert>}

            {analysis && (
                <div data-testid="analysis">
                    {analysis.accepted
                        ? <Alert variant="success">File accettato: {analysis.to_insert.length} righe da inserire
                            {analysis.update && `, ${analysis.to_delete.length} da eliminare (ABI sostituiti: ${analysis.abis_replaced.join(", ") || "nessuno"})`}</Alert>
                        : <Alert variant="danger"><strong>File rifiutato</strong>: nessuna riga verrebbe scritta</Alert>}

                    <Button className="mb-3" variant="success" disabled={!analysis.accepted || !analysis.fingerprint || applying || result !== undefined} onClick={() => setConfirming(true)}>
                        Applica
                    </Button>
                    {result && <ApplyResultPanel result={result}/>}

                    <FindingList title="Errori bloccanti" findings={analysis.errors} variant="danger"/>
                    <FindingList title="Avvisi" findings={analysis.warnings} variant="warning"/>

                    {analysis.overlaps.length > 0 && <OverlapList overlaps={analysis.overlaps}/>}

                    {analysis.accepted && analysis.to_insert.length > 0 && (
                        <div style={{maxHeight: "24rem", overflowY: "auto"}} data-testid="insert-list">
                        <Table size="sm" responsive>
                            <thead className="bg-white" style={{position: "sticky", top: 0}}><tr><th>Riga file</th><th>BIN</th><th>ABI</th><th>Low range</th><th>High range</th></tr></thead>
                            <tbody>
                            {analysis.to_insert.map((row: any, index) => (
                                <tr key={index}>
                                    <td>{analysis.insert_rows[index]}</td>
                                    <td>{row.PartitionKey}</td><td>{row.ABI}</td>
                                    <td><code>{row.LOW_RANGE}</code></td><td><code>{row.HIGH_RANGE}</code></td>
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
                    info={analysis.info}
                    summary={applySummary(analysis)}
                    busy={applying}
                    onConfirm={onApply}
                    onCancel={() => setConfirming(false)}
                />
            )}
        </div>
    );
}
