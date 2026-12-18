import React from "react";
import {Alert} from "react-bootstrap";
import {Link} from "react-router-dom";
import {ApplyResult} from "../../generated/api/ApplyResult";
import {backupFileName} from "../util/backupName";
import FindingList from "./FindingList";

/**
 * Outcome of an apply. The backend answers 200 even when a write stopped halfway
 * (`completed=false`): that is shown as a warning with every failure, never as a success.
 */
export default function ApplyResultPanel({result}: {readonly result: ApplyResult}): React.ReactElement {
    const ok = result.completed && result.verified;
    return (
        <div data-testid="apply-result">
            {ok ? (
                <Alert variant="success">Applicato: {result.written} righe scritte e verificate.</Alert>
            ) : (
                <Alert variant="warning">
                    <strong>
                        {result.completed
                            ? "Le scritture sono finite ma il risultato non è stato verificato."
                            : "L'applicazione non è stata completata."}
                    </strong>
                    <div>
                        {result.written} scritte, {result.failed} fallite, {result.not_attempted} non tentate.
                        Verifica la tabella e, se serve, ripristina il backup dalla pagina dei{" "}
                        <Link to="/bin-table/backups">backup</Link>.
                    </div>
                    <ul className="mb-0 mt-2" style={{maxHeight: "12rem", overflowY: "auto"}}>
                        {result.failures.map((failure, index) => (
                            <li key={index}>
                                {failure.operation} {failure.partition_key}/{failure.row_key}: {failure.error}
                            </li>
                        ))}
                    </ul>
                </Alert>
            )}
            {result.backup && (
                <p className="small text-muted">
                    Backup <code>{backupFileName(result.backup.blob_name)}</code> ({result.backup.operation}
                    {result.backup.source_file ? `, file ${result.backup.source_file}` : ""})
                </p>
            )}
            <FindingList title="Avvisi" severity="warning" findings={result.warnings}/>
        </div>
    );
}
