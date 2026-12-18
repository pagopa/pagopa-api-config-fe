import React from "react";
import {Button, Modal} from "react-bootstrap";

/**
 * Last stop before something is deleted for good. The caller says what is being deleted (`children`);
 * the confirm button is red so that it is not mistaken for the "apply" ones.
 */
export default function ConfirmDeleteModal({show, busy, onConfirm, onCancel, confirmLabel = "Elimina", children}: {
    readonly show: boolean;
    readonly busy: boolean;
    readonly onConfirm: () => void;
    readonly onCancel: () => void;
    readonly confirmLabel?: string;
    readonly children: React.ReactNode;
}): React.ReactElement {
    return (
        <Modal show={show} onHide={onCancel} centered>
            <Modal.Header closeButton>
                <Modal.Title>Conferma l&apos;eliminazione</Modal.Title>
            </Modal.Header>
            <Modal.Body>{children}</Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onCancel} disabled={busy}>Annulla</Button>
                <Button variant="danger" disabled={busy} onClick={onConfirm}>
                    {busy ? "Eliminazione in corso..." : confirmLabel}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
