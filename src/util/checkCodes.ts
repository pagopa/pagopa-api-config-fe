/**
 * Meaning of the check codes shown by the analyses. A static copy of the catalog of the backend
 * (`Checks.java`): `E` codes block the operation, `W` codes are warnings.
 */
export interface Check {
    readonly code: string;
    readonly description: string;
}

export interface CheckFamily {
    readonly title: string;
    readonly checks: ReadonlyArray<Check>;
}

export const CHECK_FAMILIES: Readonly<Record<string, CheckFamily>> = {
    ADD: {
        title: "Aggiunta di righe da file PSP (ADD)",
        checks: [
            {code: "ADD-E01", description: "Il file non è leggibile o non è un file Excel valido."},
            {code: "ADD-E02", description: "Manca una colonna obbligatoria (BIN, ABI, CIRCUIT, LOW_RANGE, HIGH_RANGE, PRODUCT_CATEGORY)."},
            {code: "ADD-E03", description: "Una cella di BIN, ABI, LOW_RANGE o HIGH_RANGE è numerica: deve essere testo."},
            {code: "ADD-E04", description: "Il BIN non è composto solo da cifre."},
            {code: "ADD-E05", description: "Il BIN è più lungo di 8 cifre."},
            {code: "ADD-E06", description: "L'ABI è vuoto."},
            {code: "ADD-E07", description: "LOW_RANGE o HIGH_RANGE è vuoto o non è composto solo da cifre."},
            {code: "ADD-E08", description: "LOW_RANGE o HIGH_RANGE non è lungo esattamente 19 caratteri."},
            {code: "ADD-E09", description: "LOW_RANGE o HIGH_RANGE supera il massimo di un long Java (9223372036854775807)."},
            {code: "ADD-E10", description: "LOW_RANGE è maggiore di HIGH_RANGE."},
            {code: "ADD-E11", description: "Il range ha più cifre significative della lunghezza del BIN: dopo il BIN ci può essere solo riempimento (0 nel low, 9 nell'high)."},
            {code: "ADD-E12", description: "Il BIN è già dentro un range esistente (nella tabella o in una riga precedente del file)."},
            {code: "ADD-E13", description: "Esiste già una riga con la stessa chiave (PartitionKey e RowKey uguali al BIN)."},
            {code: "ADD-W01", description: "PRODUCT_CATEGORY non è P, C, D o R: viene salvata così com'è."},
            {code: "ADD-W02", description: "Il range della nuova riga si sovrappone a righe di altri ABI."}
        ]
    },
    MIG: {
        title: "Migrazione di ABI da file CSV (MIG)",
        checks: [
            {code: "MIG-E01", description: "Il CSV non è leggibile (o non è in UTF-8)."},
            {code: "MIG-E02", description: "Manca una colonna obbligatoria (BIN, ABI_FROM, ABI_TO)."},
            {code: "MIG-E03", description: "BIN, ABI_FROM o ABI_TO è vuoto."},
            {code: "MIG-E04", description: "Il BIN non è composto solo da cifre oppure è più lungo di 8 cifre."},
            {code: "MIG-W01", description: "Il BIN non è nella tabella: non c'è nulla da aggiornare."},
            {code: "MIG-W02", description: "L'ABI della riga non è ABI_FROM: la riga resta com'è."},
            {code: "MIG-W03", description: "Il BIN è condiviso da più righe: vengono aggiornate tutte quelle con ABI_FROM."},
            {code: "MIG-W04", description: "Il BIN è fuori dal range della riga che cambia, oppure è coperto anche da altre righe."},
            {code: "MIG-W05", description: "Un range della riga è più preciso del BIN (dopo il BIN non c'è solo riempimento)."}
        ]
    },
    RST: {
        title: "Ripristino da backup (RST)",
        checks: [
            {code: "RST-E01", description: "Non esiste un backup con quel nome."},
            {code: "RST-E02", description: "Il backup non corrisponde allo sha256 o al numero di righe salvati quando è stato creato."},
            {code: "RST-E03", description: "Il backup non si può scaricare o è malformato (codifica, intestazione, chiavi duplicate)."},
            {code: "RST-E04", description: "Un range del backup supera il massimo di un long Java: afm-calculator non potrebbe caricare la tabella."},
            {code: "RST-W01", description: "Righe del backup hanno range più precisi del loro BIN: AFM non le troverà mai."},
            {code: "RST-W02", description: "Il backup non ha i dati di integrità: il controllo di sha256 e righe è saltato."}
        ]
    },
    ROW: {
        title: "Modifiche manuali di righe (ROW)",
        checks: [
            {code: "ROW-E01", description: "Il set di modifiche, o una sua operazione, è malformato."},
            {code: "ROW-E02", description: "Una modifica o un'eliminazione riguarda una riga che non esiste."},
            {code: "ROW-E03", description: "Una modifica cambia PartitionKey o RowKey: la chiave non si cambia, bisogna eliminare e inserire."},
            {code: "ROW-E04", description: "Una modifica lascia un range vuoto, non numerico, sopra il massimo di un long Java o con LOW_RANGE maggiore di HIGH_RANGE."},
            {code: "ROW-E05", description: "La stessa riga è toccata da più operazioni."},
            {code: "ROW-W01", description: "Una modifica imposta un range non lungo 19 caratteri o più preciso del BIN."},
            {code: "ROW-W02", description: "Una modifica fa sovrapporre il range a righe di altri ABI."},
            {code: "ROW-W03", description: "Un'eliminazione lascia il BIN senza nessuna riga che lo copra."}
        ]
    }
};

/** Type of a check from the letter of its code. */
export const isBlocking = (code: string): boolean => code.includes("-E");

/** Families of a list of codes, in the order of the catalog and without repetitions. */
export const familiesOf = (codes: ReadonlyArray<string>): ReadonlyArray<string> =>
    Object.keys(CHECK_FAMILIES).filter((family) => codes.some((code) => code.startsWith(`${family}-`)));
