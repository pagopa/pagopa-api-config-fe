import React, {useState} from "react";
import {Alert, Breadcrumb, Button, Card, Form, Table} from "react-bootstrap";
import {useMsal} from "@azure/msal-react";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import {MigrateAnalysis} from "../../../generated/api/MigrateAnalysis";
import {MigrateRowSummary} from "../../../generated/api/MigrateRowSummary";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import FindingList from "../../components/FindingList";
import {analyzeMigrate, applyMigrate, errorMessage, isConflict} from "../../util/binTableApi";

const STALE_ANALYSIS = "La tabella è cambiata dopo l'analisi: rianalizza il file prima di applicare.";

/** One section of the analysis; it scrolls inside its own area and is not rendered when empty. */
const Section = ({title, hint, testId, count, children}: {
    readonly title: string;
    readonly hint: string;
    readonly testId: string;
    readonly count: number;
    readonly children: React.ReactNode;
}) => (
    count === 0 ? null : (
        <Card className="mb-3">
            <Card.Header>
                <strong>{title} ({count})</strong>
                <div className="small text-muted">{hint}</div>
            </Card.Header>
            <div style={{maxHeight: "20rem", overflowY: "auto"}} data-testid={testId}>
                {children}
            </div>
        </Card>
    )
);

/** The generated type marks the summaries as optional: a missing one is simply not described. */
const rowText = (row?: MigrateRowSummary): string =>
    row ? `ABI ${row.abi} · ${row.partition_key}/${row.row_key} · ${row.low_range} – ${row.high_range}` : "";

const applySummary = (analysis: MigrateAnalysis): string =>
    `${analysis.updates.length} righe cambieranno ABI.`;

/**
 * Upload a migrate CSV (BIN;ABI_FROM;ABI_TO), see what it would change (dry-run) and apply it after a
 * confirmation. Only the ABI of the rows changes; the server stores a backup before writing.
 */
export default function BinTableMigrate(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const [file, setFile] = useState<File | undefined>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [analysis, setAnalysis] = useState<MigrateAnalysis | undefined>();
    const [confirming, setConfirming] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<ApplyResult | undefined>();

    const discardAnalysis = () => {
        setAnalysis(undefined);
        setResult(undefined);
        setError("");
    };

    const onAnalyze = async () => {
        if (!file) {
            return;
        }
        setBusy(true);
        discardAnalysis();
        try {
            setAnalysis(await analyzeMigrate(instance, accounts[0], file));
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const onApply = async (label: string) => {
        if (!file || !analysis?.fingerprint) {
            return;
        }
        setApplying(true);
        try {
            setResult(await applyMigrate(instance, accounts[0], file, analysis.fingerprint, label));
            setError("");
        } catch (err) {
            setError(isConflict(err) ? STALE_ANALYSIS : errorMessage(err));
        } finally {
            setApplying(false);
            setConfirming(false);
        }
    };

    const nothingToUpdate = analysis !== undefined && analysis.accepted && analysis.updates.length === 0;

    return (
        <div className="container-fluid bin-table-migrate">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item active>Migrate ABI</Breadcrumb.Item>
            </Breadcrumb>
            <h2>Migrate ABI</h2>
            <p>
                Cambia l&apos;ABI delle righe indicate in un CSV con le colonne <code>BIN;ABI_FROM;ABI_TO</code> (separatore <code>;</code>).
                Prima si analizza (dry-run); se è accettato lo si può applicare. Il file non viene conservato.
            </p>

            <Card className="mb-3">
                <Card.Body>
                    <Form.Group>
                        <Form.File
                            id="bin-table-migrate-file"
                            label="File CSV (.csv)"
                            accept=".csv"
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                                setFile(event.target.files?.[0]);
                                discardAnalysis();
                            }}
                        />
                    </Form.Group>
                    <Button disabled={!file || busy} onClick={onAnalyze}>
                        {busy ? "Analisi in corso..." : "Analizza"}
                    </Button>
                </Card.Body>
            </Card>

            {error && <Alert variant="danger" data-testid="bin-table-migrate-error">{error}</Alert>}

            {analysis && (
                <div data-testid="analysis">
                    {!analysis.accepted && <Alert variant="danger"><strong>File rifiutato</strong>: nessuna riga verrebbe scritta</Alert>}
                    {analysis.accepted && !nothingToUpdate && <Alert variant="success">File accettato: {analysis.updates.length} righe da aggiornare</Alert>}
                    {nothingToUpdate && <Alert variant="info">Nessuna riga da aggiornare: non verrebbe scritto nulla.</Alert>}

                    <Button className="mb-3" variant="success"
                            disabled={!analysis.accepted || nothingToUpdate || !analysis.fingerprint || applying || result !== undefined}
                            onClick={() => setConfirming(true)}>
                        Applica
                    </Button>
                    {result && <ApplyResultPanel result={result}/>}

                    <FindingList title="Errori bloccanti" findings={analysis.errors} variant="danger"/>
                    <FindingList title="Avvisi" findings={analysis.warnings} variant="warning"/>

                    <Section title="Righe da aggiornare" hint="Cambia solo l'ABI." testId="section-updates" count={analysis.updates.length}>
                        <Table size="sm" responsive>
                            <thead className="bg-white" style={{position: "sticky", top: 0}}><tr><th>Riga CSV</th><th>BIN</th><th>ABI da</th><th>ABI a</th></tr></thead>
                            <tbody>
                            {analysis.updates.map((item, index) => (
                                <tr key={index}><td>{item.row}</td><td>{item.bin}</td><td>{item.abi_from}</td><td>{item.abi_to}</td></tr>
                            ))}
                            </tbody>
                        </Table>
                    </Section>
                    <Section title="BIN non trovati" hint="Non sono nella tabella: la riga del CSV non fa nulla." testId="section-not-found" count={analysis.not_found.length}>
                        <ul className="mb-0 p-2 pl-4">
                            {analysis.not_found.map((item, index) => (
                                <li key={index}>riga {item.row}: BIN {item.bin} (atteso ABI {item.expected_abi})</li>
                            ))}
                        </ul>
                    </Section>
                    <Section title="ABI diverso da quello atteso" hint="La riga ha un altro ABI: viene lasciata com'è." testId="section-abi-mismatch" count={analysis.abi_mismatches.length}>
                        <ul className="mb-0 p-2 pl-4">
                            {analysis.abi_mismatches.map((item, index) => (
                                <li key={index}>riga {item.row}: BIN {item.bin} ha ABI {item.actual_abi}, atteso {item.expected_abi}</li>
                            ))}
                        </ul>
                    </Section>
                    <Section title="BIN condivisi da più righe" hint="Vengono aggiornate tutte le righe con l'ABI atteso." testId="section-multi-row" count={analysis.multi_row.length}>
                        <ul className="mb-0 p-2 pl-4">
                            {analysis.multi_row.map((item, index) => (
                                <li key={index}>BIN {item.bin}: {item.updated} aggiornate su {item.total}</li>
                            ))}
                        </ul>
                    </Section>
                    <Section title="BIN e range" hint="Il BIN è fuori dal range della riga che cambia, oppure è coperto anche da altre righe." testId="section-range-events" count={analysis.range_events.length}>
                        <ul className="mb-0 p-2 pl-4">
                            {analysis.range_events.map((item, index) => (
                                <li key={index}>
                                    BIN {item.bin} ({item.padded_bin}): {item.source_in_range ? "dentro" : "fuori dal range di"} <code>{rowText(item.source)}</code>
                                    {(item.additional ?? []).length > 0 && (
                                        <ul>{(item.additional ?? []).map((other, i) => <li key={i}>coperto anche da <code>{rowText(other)}</code></li>)}</ul>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </Section>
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
