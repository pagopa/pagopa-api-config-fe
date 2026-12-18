import React from "react";
import {Badge, Card, Table} from "react-bootstrap";
import {FindingDto} from "../../generated/api/FindingDto";
import {familiesOf} from "../util/checkCodes";
import CodeLegend from "./CodeLegend";
import SeverityIcon, {Severity} from "./SeverityIcon";

/** Every list has the same height, so errors and warnings line up and long outputs scroll in their own area. */
const LIST_HEIGHT = "14rem";

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * Errors or warnings of an analysis as a scrollable table: check code, row it refers to (a dash when the finding is not
 * tied to a row) and description. The question mark explains the codes of the list.
 */
export default function FindingList({title, findings, severity, rowLabel = "riga"}: {
    readonly title: string;
    readonly findings: ReadonlyArray<FindingDto>;
    /** Blocking errors get the stop sign, warnings the triangle. */
    readonly severity: Severity;
    /** What the row number of a finding counts: lines of a file, or the operations of a set of changes. */
    readonly rowLabel?: string;
}): React.ReactElement | null {
    return findings.length === 0 ? null : (
        <Card className="mb-3">
            <Card.Header className="d-flex align-items-center">
                <SeverityIcon severity={severity}/>
                <strong>{title} ({findings.length})</strong>
                <CodeLegend families={familiesOf(findings.map((finding) => finding.code ?? ""))}/>
            </Card.Header>
            <div style={{height: LIST_HEIGHT, overflowY: "auto"}} data-testid="finding-list">
                <Table size="sm" hover className="mb-0">
                    <thead className="bg-white" style={{position: "sticky", top: 0}}>
                    <tr>
                        <th className="text-nowrap pl-3">Codice</th>
                        <th className="text-right">{capitalize(rowLabel)}</th>
                        <th>Descrizione</th>
                    </tr>
                    </thead>
                    <tbody>
                    {findings.map((finding, index) => (
                        <tr key={index}>
                            <td className="text-nowrap pl-3">{finding.code && <Badge variant="light" className="border">{finding.code}</Badge>}</td>
                            <td className="text-right">{finding.row ?? "—"}</td>
                            <td>{finding.message}</td>
                        </tr>
                    ))}
                    </tbody>
                </Table>
            </div>
        </Card>
    );
}
