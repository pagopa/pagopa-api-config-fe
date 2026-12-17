import React from "react";
import {Alert} from "react-bootstrap";
import {READ_ONLY_HINT} from "../util/permissions";

/** Tells a user who cannot write why the write actions of the page are disabled. */
export default function ReadOnlyNotice(): React.ReactElement {
    return (
        <Alert variant="secondary" data-testid="read-only-notice">
            Modalità sola lettura: puoi consultare e analizzare, ma non applicare modifiche. {READ_ONLY_HINT}.
        </Alert>
    );
}
