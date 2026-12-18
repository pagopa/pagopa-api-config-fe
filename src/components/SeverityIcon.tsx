import React from "react";
import {FaExclamationTriangle, FaRegTimesCircle} from "react-icons/fa";

export type Severity = "error" | "warning";

/** Stop sign for what blocks the operation, warning triangle for what only needs attention. */
export default function SeverityIcon({severity}: {readonly severity: Severity}): React.ReactElement {
    return severity === "error"
        ? <FaRegTimesCircle className="text-danger mr-2" data-testid="icon-stop" aria-label="Bloccante" role="img"/>
        : <FaExclamationTriangle className="text-warning mr-2" data-testid="icon-warning" aria-label="Avviso" role="img"/>;
}
