import React, {useState} from "react";
import {Button, Form, Modal} from "react-bootstrap";
import {BinTableInfo} from "../../generated/api/BinTableInfo";

/** Same limit as the backend: the label is stored in the metadata of the backup. */
const MAX_LABEL = 200;

const BACKUP_NOTE = "Prima di scrivere viene salvato un backup della tabella. Se qualcosa va storto potrai ripristinarlo.";

/**
 * Last stop before a write. It names the environment and the table (the banner of the pages is gone:
 * this is the moment it matters), summarizes what will happen and lets the user label the backup.
 */
export default function ConfirmApplyModal({show, info, summary, busy, onConfirm, onCancel, note = BACKUP_NOTE, confirmLabel = "Conferma e applica"}: {
    readonly show: boolean;
    readonly info: BinTableInfo;
    readonly summary: string;
    readonly busy: boolean;
    readonly onConfirm: (label: string) => void;
    readonly onCancel: () => void;
    /** Explains what happens besides the summary; the default is the backup taken before a write. */
    readonly note?: string;
    readonly confirmLabel?: string;
}): React.ReactElement {
    const [label, setLabel] = useState("");
    return (
        <Modal show={show} onHide={onCancel} centered>
            <Modal.Header closeButton>
                <Modal.Title>Conferma la scrittura</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <p>
                    Ambiente <strong>{info.environment}</strong> · tabella <code>{info.table_name}</code>
                </p>
                <p>{summary}</p>
                <p className="small text-muted">{note}</p>
                <Form.Group controlId="bin-table-backup-label">
                    <Form.Label>Etichetta del backup</Form.Label>
                    <Form.Control
                        value={label}
                        maxLength={MAX_LABEL}
                        placeholder="Facoltativa, ad es. richiesta PSP del giorno"
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) => setLabel(event.target.value)}
                    />
                </Form.Group>
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onCancel} disabled={busy}>Annulla</Button>
                <Button variant={info.environment === "PROD" ? "danger" : "primary"} disabled={busy} onClick={() => onConfirm(label.trim())}>
                    {busy ? "Applicazione in corso..." : confirmLabel}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
