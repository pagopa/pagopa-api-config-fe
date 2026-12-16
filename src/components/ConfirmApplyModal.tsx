import React, {useState} from "react";
import {Button, Form, Modal} from "react-bootstrap";
import {BinTableInfo} from "../../generated/api/BinTableInfo";

/** Same limit as the backend: the label is stored in the metadata of the backup. */
const MAX_LABEL = 200;

/**
 * Last stop before a write. It names the environment and the table (the banner of the pages is gone:
 * this is the moment it matters), summarizes what will happen and lets the user label the backup.
 */
export default function ConfirmApplyModal({show, info, summary, busy, onConfirm, onCancel}: {
    readonly show: boolean;
    readonly info: BinTableInfo;
    readonly summary: string;
    readonly busy: boolean;
    readonly onConfirm: (label: string) => void;
    readonly onCancel: () => void;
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
                <p className="small text-muted">
                    Prima di scrivere viene salvato un backup della tabella. Se qualcosa va storto potrai ripristinarlo.
                </p>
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
                    {busy ? "Applicazione in corso..." : "Conferma e applica"}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
