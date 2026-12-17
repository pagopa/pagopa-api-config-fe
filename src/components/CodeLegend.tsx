import React from "react";
import {Table} from "react-bootstrap";
import {CHECK_FAMILIES, isBlocking} from "../util/checkCodes";
import HelpPopup from "./HelpPopup";

/** A question mark that opens a popup with the meaning of the check codes of the given families. */
export default function CodeLegend({families}: {readonly families: ReadonlyArray<string>}): React.ReactElement {
    return (
        <HelpPopup label="Significato dei codici" title="Significato dei codici">
            {families.filter((family) => CHECK_FAMILIES[family]).map((family) => (
                <div key={family} className="mb-4">
                    <h6>{CHECK_FAMILIES[family].title}</h6>
                    <Table size="sm" bordered>
                        <thead><tr><th>Codice</th><th>Tipo</th><th>Significato</th></tr></thead>
                        <tbody>
                        {CHECK_FAMILIES[family].checks.map((check) => (
                            <tr key={check.code}>
                                <td className="text-nowrap"><code>{check.code}</code></td>
                                <td className="text-nowrap">{isBlocking(check.code) ? "Errore bloccante" : "Avviso"}</td>
                                <td>{check.description}</td>
                            </tr>
                        ))}
                        </tbody>
                    </Table>
                </div>
            ))}
        </HelpPopup>
    );
}
