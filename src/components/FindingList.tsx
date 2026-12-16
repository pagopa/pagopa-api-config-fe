import React from "react";
import {Alert, Badge} from "react-bootstrap";
import {FindingDto} from "../../generated/api/FindingDto";

/** Max height of the lists of an analysis: long outputs scroll inside their own area instead of the whole page. */
const SCROLL_AREA: React.CSSProperties = {maxHeight: "20rem", overflowY: "auto"};

/** Errors or warnings of an analysis, one line each with its check code and, when known, the row it refers to. */
export default function FindingList({title, findings, variant, rowLabel = "riga"}: {
    readonly title: string;
    readonly findings: ReadonlyArray<FindingDto>;
    readonly variant: string;
    /** What the row number of a finding counts: lines of a file, or the operations of a set of changes. */
    readonly rowLabel?: string;
}): React.ReactElement | null {
    return findings.length === 0 ? null : (
        <Alert variant={variant}>
            <strong>{title} ({findings.length})</strong>
            <ul className="mb-0 mt-1" style={SCROLL_AREA} data-testid="finding-list">
                {findings.map((finding, index) => (
                    <li key={index}>
                        <Badge variant="secondary" className="mr-1">{finding.code}</Badge>
                        {finding.row !== undefined && <span>{rowLabel} {finding.row}: </span>}
                        {finding.message}
                    </li>
                ))}
            </ul>
        </Alert>
    );
}
