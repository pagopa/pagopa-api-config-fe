import React, {useCallback, useEffect, useState} from "react";
import {Alert, Breadcrumb, Button, Card} from "react-bootstrap";
import {useMsal} from "@azure/msal-react";
import {useLocation} from "react-router-dom";
import {ApplyResult} from "../../../generated/api/ApplyResult";
import {RestoreAnalysis} from "../../../generated/api/RestoreAnalysis";
import ApplyResultPanel from "../../components/ApplyResultPanel";
import BinRowsTable, {Cells} from "../../components/BinRowsTable";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import FindingList from "../../components/FindingList";
import {backupFileName} from "../../util/backupName";
import {analyzeRestore, applyRestore, errorMessage, isConflict} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";

const STALE_ANALYSIS = "La tabella è cambiata dopo l'analisi: rianalizza il backup prima di ripristinare.";

/** A group of rows of the diff (to insert, to replace, to delete) with its count. */
const Group = ({name, kind, rows, hint}: {
    readonly name: string;
    readonly kind: string;
    readonly rows: ReadonlyArray<Cells>;
    readonly hint: string;
}) => (
    <Card className="mb-3">
        <Card.Header>
            <strong>{name} (<span data-testid={`count-${kind}`}>{rows.length}</span>)</strong>
            <div className="small text-muted">{hint}</div>
        </Card.Header>
        {rows.length > 0 && <BinRowsTable rows={rows} testId={`rows-${kind}`}/>}
    </Card>
);

/**
 * Analysis and apply of a restore. The backup comes from the address (`?backup=`), chosen in the list
 * of backups. The server stores a pre-restore backup of the current table before writing.
 */
export default function BinTableRestore(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const backupName = new URLSearchParams(useLocation().search).get("backup") ?? "";
    const [analysis, setAnalysis] = useState<RestoreAnalysis | undefined>();
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<ApplyResult | undefined>();

    const analyze = useCallback(async () => {
        setAnalysis(undefined);
        setResult(undefined);
        setStale(false);
        try {
            setAnalysis(await analyzeRestore(instance, accounts[0], backupName));
            setError("");
        } catch (err) {
            setError(errorMessage(err));
        }
    }, [instance, accounts, backupName]);

    useEffect(() => {
        if (backupName !== "") {
            void analyze();
        }
    }, [analyze, backupName]);

    const onApply = async (label: string) => {
        if (!analysis) {
            return;
        }
        setApplying(true);
        try {
            setResult(await applyRestore(instance, accounts[0], backupName, analysis.fingerprint, label));
            setError("");
        } catch (err) {
            setStale(isConflict(err));
            setError(isConflict(err) ? STALE_ANALYSIS : errorMessage(err));
        } finally {
            setApplying(false);
            setConfirming(false);
        }
    };

    return (
        <div className="container-fluid bin-table-restore">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item href="/bin-table/backups">Backup</Breadcrumb.Item>
                <Breadcrumb.Item active>Ripristino</Breadcrumb.Item>
            </Breadcrumb>
            <h2>Ripristino da backup</h2>
            {backupName === "" && <Alert variant="info">Scegli un backup dalla pagina dei backup.</Alert>}

            {error && (
                <Alert variant="danger" data-testid="bin-table-restore-error">
                    {error}{" "}
                    {stale && <Button size="sm" variant="outline-danger" onClick={() => void analyze()}>Rianalizza</Button>}
                </Alert>
            )}

            {analysis && (
                <div data-testid="analysis">
                    <Card className="mb-3">
                        <Card.Body>
                            <div>Backup <code>{backupFileName(analysis.backup.blob_name)}</code></div>
                            <div>
                                {analysis.backup.operation} · {analysis.backup.created_utc.replace("T", " ").replace("Z", " UTC")}
                                {analysis.backup.label && ` · ${analysis.backup.label}`}
                                {analysis.backup.source_file && ` · file ${analysis.backup.source_file}`}
                            </div>
                            <div className="small text-muted mt-2">{analysis.note}</div>
                        </Card.Body>
                    </Card>

                    <FindingList title="Errori bloccanti" findings={analysis.errors}/>
                    <FindingList title="Avvisi" findings={analysis.warnings}/>

                    <p>
                        Righe già uguali al backup (non vengono toccate): <strong data-testid="count-unchanged">{analysis.unchanged}</strong>
                    </p>
                    <Group name="Da inserire" kind="insert" rows={analysis.to_insert as ReadonlyArray<Cells>} hint="Sono nel backup e non nella tabella."/>
                    <Group name="Da sostituire" kind="replace" rows={analysis.to_replace as ReadonlyArray<Cells>} hint="Sono in entrambi ma diverse: viene scritta la versione del backup (mostrata qui)."/>
                    <Group name="Da eliminare" kind="delete" rows={analysis.to_delete as ReadonlyArray<Cells>} hint="Sono nella tabella e non nel backup."/>

                    {!writable && <ReadOnlyNotice/>}
                    <Button className="mb-3" title={writable ? undefined : READ_ONLY_HINT} disabled={!writable || !analysis.accepted || applying || result !== undefined}
                            onClick={() => setConfirming(true)}>
                        Ripristina
                    </Button>
                    {result && <ApplyResultPanel result={result}/>}

                    <ConfirmApplyModal
                        show={confirming}
                        summary={`${analysis.to_insert.length} da inserire, ${analysis.to_replace.length} da sostituire, ${analysis.to_delete.length} da eliminare.`}
                        busy={applying}
                        onConfirm={onApply}
                        onCancel={() => setConfirming(false)}
                    />
                </div>
            )}
        </div>
    );
}
