import React, {useState} from "react";
import {Button, Form, Modal} from "react-bootstrap";

/** Same limit as the backend: the label is stored in the metadata of the backup. */
const MAX_LABEL = 200;

const BACKUP_NOTE = "Prima di scrivere viene salvato un backup della tabella. Se qualcosa va storto potrai ripristinarlo.";

/**
 * Last stop before a write: summarizes what will happen and lets the user label the backup.
 * It does not name the environment: the user knows which one the application points to.
 */
export default function ConfirmApplyModal({show, summary, busy, onConfirm, onCancel, note = BACKUP_NOTE, confirmLabel = "Conferma e applica"}: {
    readonly show: boolean;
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
                <Button disabled={busy} onClick={() => onConfirm(label.trim())}>
                    {busy ? "Applicazione in corso..." : confirmLabel}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
