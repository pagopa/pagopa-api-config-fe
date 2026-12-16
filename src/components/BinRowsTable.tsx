import React from "react";
import {Table} from "react-bootstrap";

export type Cells = Readonly<Record<string, unknown>>;

/** Rows of the BIN table in a compact table that scrolls inside its own area (a restore can list thousands). */
export default function BinRowsTable({rows, testId}: {
    readonly rows: ReadonlyArray<Cells>;
    readonly testId: string;
}): React.ReactElement {
    return (
        <div style={{maxHeight: "20rem", overflowY: "auto"}} data-testid={testId}>
            <Table size="sm" responsive>
                <thead className="bg-white" style={{position: "sticky", top: 0}}>
                <tr><th>BIN</th><th>ABI</th><th>Circuito</th><th>Low range</th><th>High range</th></tr>
                </thead>
                <tbody>
                {rows.map((row, index) => {
                    const cells = row;
                    return (
                        <tr key={`${String(cells.PartitionKey)}-${String(cells.RowKey)}-${index}`}>
                            <td>{String(cells.PartitionKey ?? "")}</td>
                            <td>{String(cells.ABI ?? "")}</td>
                            <td>{String(cells.CIRCUIT ?? "")}</td>
                            <td><code>{String(cells.LOW_RANGE ?? "")}</code></td>
                            <td><code>{String(cells.HIGH_RANGE ?? "")}</code></td>
                        </tr>
                    );
                })}
                </tbody>
            </Table>
        </div>
    );
}
