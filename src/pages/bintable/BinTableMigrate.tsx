import React, {useState} from "react";
import {Alert, Breadcrumb, Button, Card, Form, Table} from "react-bootstrap";
import {FaSearch} from "react-icons/fa";
import {useMsal} from "@azure/msal-react";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import {MigrateAnalysis} from "../../../generated/api/MigrateAnalysis";
import {MigrateRowSummary} from "../../../generated/api/MigrateRowSummary";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import FindingList from "../../components/FindingList";
import HelpPopup from "../../components/HelpPopup";
import RowRef from "../../components/RowRef";
import {analyzeMigrate, applyMigrate, errorMessage, isConflict} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";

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
const RowOf = ({row}: {readonly row?: MigrateRowSummary}) =>
    row ? <RowRef abi={row.abi} partitionKey={row.partition_key} rowKey={row.row_key} low={row.low_range} high={row.high_range}/> : null;

/** Header and rows of the findings of the analysis, which scroll inside the section. */
const FindingTable = ({columns, children}: {readonly columns: ReadonlyArray<string>; readonly children: React.ReactNode}) => (
    <Table size="sm" responsive className="mb-0">
        <thead className="bg-white" style={{position: "sticky", top: 0}}>
        <tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
    </Table>
);

const applySummary = (analysis: MigrateAnalysis): string =>
    `${analysis.updates.length} righe cambieranno ABI.`;

/**
 * Upload a migrate CSV (BIN;ABI_FROM;ABI_TO), see what it would change (dry-run) and apply it after a
 * confirmation. Only the ABI of the rows changes; the server stores a backup before writing.
 */
export default function BinTableMigrate(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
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

            <Card className="mb-3">
                <Card.Body>
                    <Form.Group>
                        <Form.Label className="d-flex align-items-center">
                            File CSV (.csv)
                            <HelpPopup label="Istruzioni del file" title="Come funziona">
                                <p>
                                    Cambia l&apos;ABI delle righe indicate in un CSV con le colonne <code>BIN;ABI_FROM;ABI_TO</code> (separatore <code>;</code>).
                                </p>
                                <p className="mb-0">
                                    Prima si analizza (dry-run); se è accettato lo si può applicare. Il file non viene conservato.
                                </p>
                            </HelpPopup>
                        </Form.Label>
                        <Form.File
                            id="bin-table-migrate-file"
                            accept=".csv"
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                                setFile(event.target.files?.[0]);
                                discardAnalysis();
                            }}
                        />
                    </Form.Group>
                    <Button disabled={!file || busy} onClick={onAnalyze}>
                        {busy ? "Analisi in corso..." : <>Analizza <FaSearch/></>}
                    </Button>
                </Card.Body>
            </Card>

            {error && <Alert variant="danger" data-testid="bin-table-migrate-error">{error}</Alert>}

            {analysis && (
                <div data-testid="analysis">
                    {!analysis.accepted && <Alert variant="danger"><strong>File rifiutato</strong>: nessuna riga verrebbe scritta</Alert>}
                    {analysis.accepted && !nothingToUpdate && <Alert variant="success">File accettato: {analysis.updates.length} righe da aggiornare</Alert>}
                    {nothingToUpdate && <Alert variant="info">Nessuna riga da aggiornare: non verrebbe scritto nulla.</Alert>}

                    {!writable && <ReadOnlyNotice/>}
                    <Button className="mb-3" title={writable ? undefined : READ_ONLY_HINT}
                            disabled={!writable || !analysis.accepted || nothingToUpdate || !analysis.fingerprint || applying || result !== undefined}
                            onClick={() => setConfirming(true)}>
                        Applica
                    </Button>
                    {result && <ApplyResultPanel result={result}/>}

                    <FindingList title="Errori bloccanti" findings={analysis.errors}/>
                    <FindingList title="Avvisi" findings={analysis.warnings}/>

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
                        <FindingTable columns={["Riga CSV", "BIN", "ABI atteso"]}>
                            {analysis.not_found.map((item, index) => (
                                <tr key={index}><td>{item.row}</td><td>{item.bin}</td><td>{item.expected_abi}</td></tr>
                            ))}
                        </FindingTable>
                    </Section>
                    <Section title="ABI diverso da quello atteso" hint="La riga ha un altro ABI: viene lasciata com'è." testId="section-abi-mismatch" count={analysis.abi_mismatches.length}>
                        <FindingTable columns={["Riga CSV", "BIN", "ABI trovato", "ABI atteso"]}>
                            {analysis.abi_mismatches.map((item, index) => (
                                <tr key={index}><td>{item.row}</td><td>{item.bin}</td><td>{item.actual_abi}</td><td>{item.expected_abi}</td></tr>
                            ))}
                        </FindingTable>
                    </Section>
                    <Section title="BIN condivisi da più righe" hint="Vengono aggiornate tutte le righe con l'ABI atteso." testId="section-multi-row" count={analysis.multi_row.length}>
                        <FindingTable columns={["BIN", "Righe aggiornate"]}>
                            {analysis.multi_row.map((item, index) => (
                                <tr key={index}><td>{item.bin}</td><td>{item.updated} su {item.total}</td></tr>
                            ))}
                        </FindingTable>
                    </Section>
                    <Section title="BIN e range" hint="Il BIN è fuori dal range della riga che cambia, oppure è coperto anche da altre righe." testId="section-range-events" count={analysis.range_events.length}>
                        <FindingTable columns={["BIN", "Riga che cambia", "Posizione del BIN", "Altre righe che coprono il BIN"]}>
                            {analysis.range_events.map((item, index) => (
                                <tr key={index}>
                                    <td>{item.bin}<div className="small text-muted">{item.padded_bin}</div></td>
                                    <td><RowOf row={item.source}/></td>
                                    <td>{item.source_in_range ? "Dentro il range della riga" : "Fuori dal range della riga"}</td>
                                    <td>
                                        {(item.additional ?? []).length === 0 ? <span className="text-muted">nessuna</span>
                                            : (item.additional ?? []).map((other, i) => <RowOf key={i} row={other}/>)}
                                    </td>
                                </tr>
                            ))}
                        </FindingTable>
                    </Section>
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
