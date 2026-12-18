import React from "react";
import {compareDigits, DigitRange, ratioInWindow, windowOf} from "../util/rangeMath";

export interface Lane extends DigitRange {
    /** Text shown above the bar. */
    readonly label: string;
    /** What the bar is: an existing row, a row of the file, or a row that collides. */
    readonly kind: "table" | "file" | "conflict";
}

interface IProps {
    readonly lanes: ReadonlyArray<Lane>;
    /** Part of the axis shared by the lanes that is in conflict: drawn hatched on every bar that covers it. */
    readonly conflictZone?: DigitRange;
}

/** Share of the width under which a range is still drawn so that it stays visible. */
const MIN_WIDTH_PERCENT = 0.5;

const LANE_COLORS: Readonly<Record<Lane["kind"], string>> = {
    table: "#5c6f82",
    file: "#0066cc",
    conflict: "#d9364f"
};

/** White diagonal stripes drawn over a bar: the part of the range that collides. */
const HATCH = "repeating-linear-gradient(135deg, rgba(255,255,255,.85) 0, rgba(255,255,255,.85) 3px, transparent 3px, transparent 7px)";

/**
 * Draws ranges one per lane over a shared horizontal axis, so overlaps can be seen at a glance.
 * Each lane shows its label and exact range above the bar; the conflict zone, if given, is hatched.
 * Positions come from string math (see rangeMath), never from JS numbers.
 */
export default function RangeLanes({lanes, conflictZone}: IProps): React.ReactElement {
    if (lanes.length === 0) {
        return <p className="text-muted">Nessun intervallo da mostrare</p>;
    }
    const window = windowOf(lanes);
    const percent = (value: string): number => ratioInWindow(value, window.low, window.high) * 100;
    const place = (range: DigitRange) => {
        const left = percent(range.low);
        return {left, width: Math.max(MIN_WIDTH_PERCENT, percent(range.high) - left)};
    };

    return (
        <div className="range-lanes" data-testid="range-lanes">
            {lanes.map((lane, index) => {
                const bar = place(lane);
                // the hatched part is relative to the bar, so it is expressed as a share of the bar itself
                const zone = conflictZone && compareDigits(conflictZone.low, lane.low) >= 0 && compareDigits(conflictZone.high, lane.high) <= 0
                    ? place(conflictZone)
                    : undefined;
                return (
                    <div key={`${lane.label}-${index}`} className="mb-2">
                        <div className="d-flex justify-content-between small">
                            <strong>{lane.label}</strong>
                            <code className="text-muted">{lane.low} – {lane.high}</code>
                        </div>
                        <div className="position-relative bg-light border" style={{height: "1.25rem"}}>
                            <div
                                className={`position-absolute h-100 range-lane-${lane.kind}`}
                                title={`${lane.low} - ${lane.high}`}
                                style={{left: `${bar.left}%`, width: `${bar.width}%`, background: LANE_COLORS[lane.kind]}}
                            />
                            {zone && (
                                <div
                                    className="position-absolute h-100 range-lane-conflict-zone"
                                    style={{left: `${zone.left}%`, width: `${zone.width}%`, backgroundImage: HATCH}}
                                />
                            )}
                        </div>
                    </div>
                );
            })}
            {conflictZone && (
                <div className="small mt-1" data-testid="conflict-zone">
                    <span className="d-inline-block align-middle mr-1 border"
                          style={{width: "1.5rem", height: ".75rem", background: LANE_COLORS.conflict, backgroundImage: HATCH}}/>
                    Zona in conflitto: <code>{conflictZone.low} – {conflictZone.high}</code>
                    {compareDigits(conflictZone.low, window.low) === 0 && compareDigits(conflictZone.high, window.high) === 0 &&
                        <span className="text-muted"> (gli intervalli coincidono)</span>}
                </div>
            )}
        </div>
    );
}
