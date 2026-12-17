import React, {useCallback, useEffect, useState} from "react";
import {Breadcrumb, Button, Form, OverlayTrigger, Table, Tooltip} from "react-bootstrap";
import {FaSyncAlt} from "react-icons/fa";
import {useMsal} from "@azure/msal-react";
import {Link} from "react-router-dom";
import {BackupDto} from "../../../generated/api/BackupDto";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import Paginator from "../../components/Paginator";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import {createBackup, errorMessage, listBackups} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";
import {notifyError, notifySuccess} from "../../util/notify";

const PAGE_SIZE = 20;
const MANUAL_NOTE = "Viene salvata una copia della tabella così com'è adesso: nessuna riga viene modificata.";

/** Backups come newest first: the one a user wants to restore is usually the latest. */
const newestFirst = (backups: ReadonlyArray<BackupDto>): ReadonlyArray<BackupDto> =>
    [...backups].sort((a, b) => b.created_utc.localeCompare(a.created_utc));

/** Backups of the table of this environment: take a manual one or choose one to restore. */
export default function BinTableBackups(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const [backups, setBackups] = useState<ReadonlyArray<BackupDto> | undefined>();
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [page, setPage] = useState(0);
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            setBackups(newestFirst(await listBackups(instance, accounts[0], from, to)));
            // a new list (other dates, or a backup just taken) starts again from the newest
            setPage(0);
        } catch (err) {
            notifyError(errorMessage(err));
        }
    }, [instance, accounts, from, to]);

    useEffect(() => {
        void load();
    }, [load]);

    const onConfirm = async (label: string) => {
        setBusy(true);
        try {
            await createBackup(instance, accounts[0], label);
            notifySuccess("Backup creato.");
            await load();
        } catch (err) {
            notifyError(errorMessage(err));
        } finally {
            setBusy(false);
            setConfirming(false);
        }
    };

    return (
        <div className="container-fluid bin-table-backups">
            <Breadcrumb>
                <Breadcrumb.Item href="/bin-table">BIN Table</Breadcrumb.Item>
                <Breadcrumb.Item active>Backup</Breadcrumb.Item>
            </Breadcrumb>
            <div className="d-flex justify-content-between align-items-center">
                <h2>Backup</h2>
                <Button disabled={!writable} title={writable ? undefined : READ_ONLY_HINT} onClick={() => setConfirming(true)}>Backup manuale</Button>
            </div>
            {!writable && <ReadOnlyNotice/>}
            <p>
                Ogni scrittura salva prima la tabella. Un backup contiene la tabella <strong>prima</strong> dell&apos;operazione indicata:
                ripristinarlo la riporta a quel momento.
            </p>


            <Form inline className="mb-3" onSubmit={(event: React.FormEvent) => event.preventDefault()}>
                <Form.Label htmlFor="backups-from" className="mr-2">Dal</Form.Label>
                <Form.Control id="backups-from" type="date" className="mr-3" value={from}
                              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setFrom(event.target.value)}/>
                <Form.Label htmlFor="backups-to" className="mr-2">Al</Form.Label>
                <Form.Control id="backups-to" type="date" className="mr-3" value={to}
                              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setTo(event.target.value)}/>
            </Form>

            <div data-testid="backup-list">
                <Table hover responsive size="sm">
                    <thead>
                    <tr><th>Data (UTC)</th><th>Operazione</th><th>Etichetta</th><th>File di origine</th><th>Righe</th><th/></tr>
                    </thead>
                    <tbody>
                    {backups?.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((backup, index) => (
                        <tr key={backup.blob_name}>
                            <td>{backup.created_utc.replace("T", " ").replace("Z", "")}</td>
                            <td data-testid="backup-operation">{backup.operation}</td>
                            <td>{backup.label}</td>
                            <td>{backup.source_file}</td>
                            <td>{backup.row_count}</td>
                            <td className="text-right">
                                <OverlayTrigger placement="top" overlay={<Tooltip id={`tooltip-restore-${index}`}>{writable ? "Ripristina" : READ_ONLY_HINT}</Tooltip>}>
                                    {writable
                                        ? <Link to={`/bin-table/restore?backup=${encodeURIComponent(backup.blob_name)}`} aria-label="Ripristina" className="text-body">
                                            <FaSyncAlt/>
                                        </Link>
                                        : <FaSyncAlt role="button" aria-label="Ripristina" aria-disabled className="text-muted"/>}
                                </OverlayTrigger>
                            </td>
                        </tr>
                    ))}
                    </tbody>
                </Table>
            </div>
            {backups && backups.length > PAGE_SIZE && (
                <Paginator
                    pageInfo={{
                        page,
                        limit: PAGE_SIZE,
                        items_found: Math.min(PAGE_SIZE, backups.length - page * PAGE_SIZE),
                        total_items: backups.length,
                        total_pages: Math.ceil(backups.length / PAGE_SIZE)
                    }}
                    onPageChanged={setPage}/>
            )}
            {backups && backups.length === 0 && <p className="text-muted">Nessun backup nel periodo</p>}

            <ConfirmApplyModal
                show={confirming}
                summary="Backup manuale della tabella."
                note={MANUAL_NOTE}
                confirmLabel="Conferma e applica"
                busy={busy}
                onConfirm={onConfirm}
                onCancel={() => setConfirming(false)}
            />
        </div>
    );
}
