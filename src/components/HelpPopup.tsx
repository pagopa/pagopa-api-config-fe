import React, {useState} from "react";
import {Button, Modal} from "react-bootstrap";
import {FaQuestionCircle} from "react-icons/fa";

/** A question mark that opens a popup with the given help text. */
export default function HelpPopup({label, title, children}: {
    /** Accessible name of the question mark. */
    readonly label: string;
    readonly title: string;
    readonly children: React.ReactNode;
}): React.ReactElement {
    const [open, setOpen] = useState(false);
    return (
        <>
            <FaQuestionCircle role="button" aria-label={label} className="text-muted mx-2" onClick={() => setOpen(true)}/>
            <Modal show={open} onHide={() => setOpen(false)} size="lg" scrollable>
                <Modal.Header closeButton>
                    <Modal.Title>{title}</Modal.Title>
                </Modal.Header>
                <Modal.Body>{children}</Modal.Body>
                <Modal.Footer>
                    <Button onClick={() => setOpen(false)}>Chiudi</Button>
                </Modal.Footer>
            </Modal>
        </>
    );
}
