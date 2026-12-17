import React from "react";

/** A row of the BIN table in words: ABI and key on the first line, the range quieter on the second. */
export default function RowRef({abi, partitionKey, rowKey, low, high}: {
    readonly abi?: string;
    readonly partitionKey?: string;
    readonly rowKey?: string;
    readonly low?: string;
    readonly high?: string;
}): React.ReactElement {
    return (
        <div>
            <div>ABI <strong>{abi}</strong> · chiave {partitionKey}/{rowKey}</div>
            <div className="small text-muted">range {low} – {high}</div>
        </div>
    );
}
