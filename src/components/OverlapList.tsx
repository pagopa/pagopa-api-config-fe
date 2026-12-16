import React from "react";
import {Badge, Card} from "react-bootstrap";
import {OverlapDto} from "../../generated/api/OverlapDto";
import {compareDigits, DigitRange} from "../util/rangeMath";
import RangeLanes, {Lane} from "./RangeLanes";

/** Where the colliding ranges come from: the rows of a PSP file or the operations of a set of manual changes. */
export type OverlapSource = "file" | "operation";

const WORDS: Readonly<Record<OverlapSource, {readonly lane: string; readonly heading: string; readonly hint: string}>> = {
    file: {lane: "File · riga", heading: "Riga {n} del file", hint: "Per ogni riga del file, le righe con cui si sovrappone."},
    operation: {lane: "Operazione", heading: "Operazione {n}", hint: "Per ogni operazione, le righe della tabella con cui il range si sovrappone."}
};

const ownLane = (overlap: OverlapDto, source: OverlapSource): Lane =>
    ({label: `${WORDS[source].lane} ${overlap.row} · BIN ${overlap.bin} · ABI ${overlap.abi}`, low: overlap.low_range, high: overlap.high_range, kind: "file"});

const conflictLane = (conflict: OverlapDto["conflicts"][number], source: OverlapSource): Lane => ({
    label: conflict.source === "table"
        ? `Tabella · BIN ${conflict.partition_key ?? ""} · ABI ${conflict.abi ?? ""}`
        : `${WORDS[source].lane} ${conflict.file_row ?? ""}`,
    low: conflict.low_range ?? "0",
    high: conflict.high_range ?? "0",
    kind: "conflict"
});

/** Part of the axis covered by both ranges (the ranges are known to overlap). */
const intersectionOf = (a: DigitRange, b: DigitRange): DigitRange => ({
    low: compareDigits(a.low, b.low) >= 0 ? a.low : b.low,
    high: compareDigits(a.high, b.high) <= 0 ? a.high : b.high
});

/** Every row that collides, with one comparison per colliding row. */
export default function OverlapList({overlaps, source}: {
    readonly overlaps: ReadonlyArray<OverlapDto>;
    readonly source: OverlapSource;
}): React.ReactElement {
    return (
        <Card className="mb-3">
            <Card.Header>
                <strong>Intervalli sovrapposti ({overlaps.length})</strong>
                <div className="small text-muted">
                    {WORDS[source].hint} Le barre sono su una scala comune; la zona tratteggiata è la parte in conflitto.
                </div>
            </Card.Header>
            <Card.Body style={{maxHeight: "32rem", overflowY: "auto"}} data-testid="overlap-list">
                {overlaps.map((overlap) => (
                    <div key={overlap.row} className="mb-4">
                        <h6>
                            {WORDS[source].heading.replace("{n}", String(overlap.row))}{" "}
                            <Badge variant="danger">{overlap.conflicts.length} {overlap.conflicts.length === 1 ? "conflitto" : "conflitti"}</Badge>
                        </h6>
                        {overlap.conflicts.map((conflict, index) => {
                            const own = ownLane(overlap, source);
                            const other = conflictLane(conflict, source);
                            return (
                                <div key={index} className="border rounded p-2 mb-2">
                                    <RangeLanes lanes={[own, other]} conflictZone={intersectionOf(own, other)}/>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </Card.Body>
        </Card>
    );
}
