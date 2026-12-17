import React from "react";
import {Badge, Card} from "react-bootstrap";
import {FindingDto} from "../../generated/api/FindingDto";
import {familiesOf} from "../util/checkCodes";
import CodeLegend from "./CodeLegend";

/** Every list has the same height, so errors and warnings line up and long outputs scroll in their own area. */
const LIST_HEIGHT = "14rem";

/**
 * Errors or warnings of an analysis as a plain scrollable list, one line each with its check code and,
 * when known, the row it refers to. The question mark explains the codes of the list.
 */
export default function FindingList({title, findings, rowLabel = "riga"}: {
    readonly title: string;
    readonly findings: ReadonlyArray<FindingDto>;
    /** What the row number of a finding counts: lines of a file, or the operations of a set of changes. */
    readonly rowLabel?: string;
}): React.ReactElement | null {
    return findings.length === 0 ? null : (
        <Card className="mb-3">
            <Card.Header className="d-flex align-items-center">
                <strong>{title} ({findings.length})</strong>
                <CodeLegend families={familiesOf(findings.map((finding) => finding.code ?? ""))}/>
            </Card.Header>
            <ul className="mb-0 py-2 pl-4 pr-2" style={{height: LIST_HEIGHT, overflowY: "auto"}} data-testid="finding-list">
                {findings.map((finding, index) => (
                    <li key={index}>
                        {finding.code && <Badge variant="light" className="border mr-1">{finding.code}</Badge>}
                        {finding.row !== undefined && <span>{rowLabel} {finding.row}: </span>}
                        {finding.message}
                    </li>
                ))}
            </ul>
        </Card>
    );
}
