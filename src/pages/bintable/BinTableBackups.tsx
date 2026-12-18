import React, {useCallback, useEffect, useState} from "react";
import {Breadcrumb, Button, Form, OverlayTrigger, Table, Tooltip} from "react-bootstrap";
import {FaSyncAlt, FaTrash} from "react-icons/fa";
import {useMsal} from "@azure/msal-react";
import {Link} from "react-router-dom";
import {BackupDto} from "../../../generated/api/BackupDto";
import {BackupList} from "../../../generated/api/BackupList";
import ConfirmApplyModal from "../../components/ConfirmApplyModal";
import ConfirmDeleteModal from "../../components/ConfirmDeleteModal";
import Paginator from "../../components/Paginator";
import ReadOnlyNotice from "../../components/ReadOnlyNotice";
import {backupFileName} from "../../util/backupName";
import {createBackup, deleteBackup, errorMessage, listBackups} from "../../util/binTableApi";
import {READ_ONLY_HINT, useCanWrite} from "../../util/permissions";
import {notifyError, notifySuccess} from "../../util/notify";

const PAGE_SIZE = 20;
const MANUAL_NOTE = "Viene salvata una copia della tabella così com'è adesso: nessuna riga viene modificata.";

/**
 * Backups of the table of this environment: take a manual one, choose one to restore or delete one.
 * The server sorts them (newest first) and cuts the pages.
 */
export default function BinTableBackups(): React.ReactElement {
    const {instance, accounts} = useMsal();
    const writable = useCanWrite();
    const [list, setList] = useState<BackupList | undefined>();
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [page, setPage] = useState(0);
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState<BackupDto | undefined>();
    const [busy, setBusy] = useState(false);

    const fetchPage = useCallback(async (target: number) => {
        try {
            const result = await listBackups(instance, accounts[0], from, to, target, PAGE_SIZE);
            if (result.backups.length === 0 && target > 0) {
                // the page is gone (its last backup was deleted): go to the last one that exists
                setPage(Math.max(0, result.page_info.total_pages - 1));
                return;
            }
            setList(result);
        } catch (err) {
            notifyError(errorMessage(err));
        }
    }, [instance, accounts, from, to]);

    useEffect(() => {
        void fetchPage(page);
    }, [fetchPage, page]);

    /** Other dates mean another list: it starts again from the newest backup. */
    const changeDate = (set: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
        set(event.target.value);
        setPage(0);
    };

    const onConfirm = async (label: string) => {
        setBusy(true);
        try {
            await createBackup(instance, accounts[0], label);
            notifySuccess("Backup creato.");
            // the new backup is the newest: it is on the first page
            if (page === 0) {
                await fetchPage(0);
            } else {
                setPage(0);
            }
        } catch (err) {
            notifyError(errorMessage(err));
        } finally {
            setBusy(false);
            setConfirming(false);
        }
    };

    const onDelete = async (backup: BackupDto) => {
        setBusy(true);
        try {
            await deleteBackup(instance, accounts[0], backupFileName(backup.blob_name));
            notifySuccess("Backup eliminato.");
            await fetchPage(page);
        } catch (err) {
            notifyError(errorMessage(err));
        } finally {
            setBusy(false);
            setDeleting(undefined);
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
                              onChange={changeDate(setFrom)}/>
                <Form.Label htmlFor="backups-to" className="mr-2">Al</Form.Label>
                <Form.Control id="backups-to" type="date" className="mr-3" value={to}
                              onChange={changeDate(setTo)}/>
            </Form>

            <div data-testid="backup-list">
                <Table hover responsive size="sm">
                    <thead>
                    <tr><th>Data (UTC)</th><th>Operazione</th><th>Etichetta</th><th>File di origine</th><th>Righe</th><th/></tr>
                    </thead>
                    <tbody>
                    {list?.backups.map((backup, index) => (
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
                                <OverlayTrigger placement="top" overlay={<Tooltip id={`tooltip-delete-${index}`}>{writable ? "Elimina" : READ_ONLY_HINT}</Tooltip>}>
                                    <FaTrash role="button" aria-label="Elimina" aria-disabled={!writable} className={writable ? "ml-3" : "ml-3 text-muted"}
                                             onClick={writable ? () => setDeleting(backup) : undefined}/>
                                </OverlayTrigger>
                            </td>
                        </tr>
                    ))}
                    </tbody>
                </Table>
            </div>
            {list && list.page_info.total_pages > 1 && <Paginator pageInfo={list.page_info} onPageChanged={setPage}/>}
            {list && list.backups.length === 0 && <p className="text-muted">Nessun backup nel periodo</p>}

            <ConfirmApplyModal
                show={confirming}
                summary="Backup manuale della tabella."
                note={MANUAL_NOTE}
                confirmLabel="Conferma e applica"
                busy={busy}
                onConfirm={onConfirm}
                onCancel={() => setConfirming(false)}
            />

            <ConfirmDeleteModal
                show={deleting !== undefined}
                busy={busy}
                confirmLabel="Elimina backup"
                onConfirm={() => deleting && void onDelete(deleting)}
                onCancel={() => setDeleting(undefined)}
            >
                {deleting && (
                    <>
                        <p>Stai per eliminare il backup <strong>{backupFileName(deleting.blob_name)}</strong>
                            {deleting.label && <> ({deleting.label})</>}.</p>
                        <p className="mb-0">L&apos;operazione non può essere annullata: il backup non potrà più essere ripristinato.</p>
                    </>
                )}
            </ConfirmDeleteModal>
        </div>
    );
}
