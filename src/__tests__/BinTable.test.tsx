import React from "react";
import {act, fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTable from "../pages/bintable/BinTable";
import {ChangeBasketProvider} from "../util/ChangeBasket";
import {WRITERS_GROUP_ID} from "../util/permissions";
import * as api from "../util/binTableApi";
import * as notify from "../util/notify";

/**
 * @jest-environment jsdom
 */

// stable references: new accounts or instance objects on every render would re-trigger the page effects forever
const mockInstance = {};
const mockWriter = [{idTokenClaims: {groups: [WRITERS_GROUP_ID]}}];
const mockReader = [{idTokenClaims: {groups: ["some-other-group"]}}];
// eslint-disable-next-line functional/no-let
let mockAccounts = mockWriter;
jest.mock("@azure/msal-react", () => ({useMsal: () => ({instance: mockInstance, accounts: mockAccounts})}));
jest.mock("../util/binTableApi");
jest.mock("../util/notify");

const pageOf = (rows: Array<Record<string, string>>) => ({
    rows,
    page_info: {page: 0, limit: 50, items_found: rows.length, total_pages: 1, total_items: rows.length}
});
const row = {PartitionKey: "402360", RowKey: "402360", ABI: "36081", CIRCUIT: "VISA", LOW_RANGE: "4023600000000000000", HIGH_RANGE: "4023609999999999999", PRODUCT_CATEGORY: "D"};

const renderPage = () => render(<MemoryRouter><ChangeBasketProvider><BinTable/></ChangeBasketProvider></MemoryRouter>);

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.fetchRows as jest.Mock).mockResolvedValue(pageOf([row]));
});

test("shows the rows, with 19-digit ranges untouched, and no environment banner", async () => {
    renderPage();

    expect(await screen.findByText("4023609999999999999")).toBeInTheDocument();
    expect(screen.queryByTestId("bin-table-info")).not.toBeInTheDocument();
});

test("filters are sent once, after the user stops typing, from page 0", async () => {
    renderPage();
    await screen.findByText("402360");
    (api.fetchRows as jest.Mock).mockClear();

    jest.useFakeTimers();
    try {
        // three keystrokes in quick succession: nothing is sent while the user is still typing
        fireEvent.change(screen.getByLabelText("ABI"), {target: {value: "3"}});
        act(() => { jest.advanceTimersByTime(200); });
        fireEvent.change(screen.getByLabelText("ABI"), {target: {value: "36"}});
        act(() => { jest.advanceTimersByTime(200); });
        fireEvent.change(screen.getByLabelText("ABI"), {target: {value: "36081"}});
        expect(api.fetchRows).not.toHaveBeenCalled();

        act(() => { jest.advanceTimersByTime(400); });
    } finally {
        jest.useRealTimers();
    }

    await waitFor(() => expect(api.fetchRows).toHaveBeenCalledTimes(1));
    expect(api.fetchRows).toHaveBeenLastCalledWith(
        expect.anything(), expect.anything(), {bin: "", abi: "36081", circuit: ""}, 0, 20);
});

test("the reset button clears the filters and reloads", async () => {
    renderPage();
    await screen.findByText("402360");
    fireEvent.change(screen.getByLabelText("ABI"), {target: {value: "36081"}});

    fireEvent.click(screen.getByText("Azzera"));

    expect(screen.getByLabelText("ABI")).toHaveValue("");
    await waitFor(() => expect(api.fetchRows).toHaveBeenLastCalledWith(
        expect.anything(), expect.anything(), {bin: "", abi: "", circuit: ""}, 0, 20));
});

test("an unconfigured environment shows the server message instead of an empty table", async () => {
    (api.fetchRows as jest.Mock).mockRejectedValue(new Error("503"));
    renderPage();

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-error")).toBeNull();
});

test("an empty result says so", async () => {
    (api.fetchRows as jest.Mock).mockResolvedValue(pageOf([]));
    renderPage();

    expect(await screen.findByText("Nessuna riga trovata")).toBeInTheDocument();
});

test("the link to the changes shows how many are waiting, starting from none", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(screen.getByRole("link", {name: "Modifiche (0)"})).toHaveAttribute("href", "/bin-table/changes");
});

test("editing a row puts only what changed in the basket and marks the row", async () => {
    renderPage();
    await screen.findByText("402360");

    fireEvent.click(screen.getByLabelText("Modifica"));
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Circuito"), {target: {value: "MASTERCARD"}});
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(screen.getByRole("link", {name: "Modifiche (1)"})).toBeInTheDocument();
    expect(screen.getByText("modifica in coda")).toBeInTheDocument();
    // the table itself is not touched: nothing is written until the changes are applied
    expect(screen.getByText("VISA")).toBeInTheDocument();
});

test("editing a row a second time shows what is already waiting", async () => {
    renderPage();
    await screen.findByText("402360");
    fireEvent.click(screen.getByLabelText("Modifica"));
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Circuito"), {target: {value: "MASTERCARD"}});
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    fireEvent.click(screen.getByLabelText("Modifica"));

    expect(within(screen.getByRole("dialog")).getByLabelText("Circuito")).toHaveValue("MASTERCARD");
});

test("deleting a row queues the delete and the row says so", async () => {
    renderPage();
    await screen.findByText("402360");

    fireEvent.click(screen.getByLabelText("Elimina"));

    expect(screen.getByRole("link", {name: "Modifiche (1)"})).toBeInTheDocument();
    expect(screen.getByText("eliminazione in coda")).toBeInTheDocument();
});

test("a new row goes to the basket as an insert", async () => {
    renderPage();
    await screen.findByText("402360");

    fireEvent.click(screen.getByText("Nuova Riga"));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("BIN"), {target: {value: "535500"}});
    fireEvent.change(dialog.getByLabelText("ABI"), {target: {value: "03069"}});
    fireEvent.click(screen.getByText("Aggiungi alle modifiche"));

    expect(screen.getByRole("link", {name: "Modifiche (1)"})).toBeInTheDocument();
});

test("the header buttons come in the order of use and all have the primary style", async () => {
    renderPage();
    await screen.findByText("402360");

    const header = screen.getByTestId("bin-table-actions");
    const labels = within(header).getAllByRole(/link|button/).map((element) => element.textContent?.trim());
    expect(labels).toEqual(["Carica File", "Migrate ABI", "Backup", "Nuova Riga", "Modifiche (0)"]);
    within(header).getAllByRole(/link|button/).forEach((element) => {
        expect(element).toHaveClass("btn-primary");
        expect(element.className).not.toMatch(/outline|success|warning|secondary/);
    });
});

test("the new row button carries a plus like the other lists", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(screen.getByText("Nuova Riga").querySelector("svg")).not.toBeNull();
});

test("low and high range look like the other cells", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(screen.getByText("4023600000000000000").tagName).toBe("TD");
    expect(screen.getByText("4023609999999999999").tagName).toBe("TD");
});

test("rows have the edit and delete icons of the other lists, with tooltip text as label", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(screen.getByLabelText("Modifica").tagName.toLowerCase()).toBe("svg");
    expect(screen.getByLabelText("Elimina").tagName.toLowerCase()).toBe("svg");
    expect(screen.queryByText("Modifica")).toBeNull();
});

test("the table asks the server for 20 rows per page", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(api.fetchRows).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), 0, 20);
});

test("a reader can browse and filter the table but cannot queue a change", async () => {
    mockAccounts = mockReader;
    renderPage();
    await screen.findByText("402360");

    expect(screen.getByText(/Nuova Riga/).closest("button")).toBeDisabled();
    expect(screen.getByLabelText("Modifica")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText("Elimina")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByLabelText("Modifica"));
    fireEvent.click(screen.getByLabelText("Elimina"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/Modifiche \(0\)/)).toBeInTheDocument();
    // reading is untouched
    expect(screen.getByLabelText("ABI")).toBeEnabled();
    expect(screen.getByText("Carica File")).toBeInTheDocument();
    expect(screen.getByText(/sola lettura/i)).toBeInTheDocument();
});

test("a writer sees no read-only notice", async () => {
    renderPage();
    await screen.findByText("402360");

    expect(screen.queryByText(/sola lettura/i)).toBeNull();
});
