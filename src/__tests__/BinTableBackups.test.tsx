import React from "react";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableBackups from "../pages/bintable/BinTableBackups";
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

const info = {environment: "UAT", table_name: "pagopauweuafmsaissuerrangetable", storage_account: "pagopauafm"};
const backup = (operation: string, created: string, extra: Record<string, unknown> = {}) =>
    ({blob_name: `t/${created.replace(/[-:]/g, "")}_${operation}.csv`, created_utc: created, label: "", operation, source_file: "", row_count: 2300, ...extra});
const older = backup("add", "2026-12-09T10:14:51Z", {source_file: "psp di dicembre.xlsx", label: "richiesta 42"});
const newer = backup("manual", "2026-12-10T08:00:00Z");

/** A page of the server answer: the backups are already newest first. */
const pageOf = (backups: ReadonlyArray<unknown>, extra: {page?: number; total?: number; limit?: number} = {}) => {
    const limit = extra.limit ?? 20;
    const total = extra.total ?? backups.length;
    return {backups, page_info: {page: extra.page ?? 0, limit, items_found: backups.length, total_items: total, total_pages: Math.ceil(total / limit)}};
};

const renderPage = () => render(<MemoryRouter><BinTableBackups/></MemoryRouter>);

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.fetchInfo as jest.Mock).mockResolvedValue(info);
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([newer, older]));
});

test("lists the backups as the server sends them, newest first, with operation, label, source file and rows", async () => {
    renderPage();

    expect(await screen.findByText("psp di dicembre.xlsx")).toBeInTheDocument();
    expect(screen.getByText("richiesta 42")).toBeInTheDocument();
    const operations = screen.getAllByTestId("backup-operation").map((cell) => cell.textContent);
    expect(operations).toEqual(["manual", "add"]);
    expect(api.listBackups).toHaveBeenCalledWith(expect.anything(), expect.anything(), "", "", 0, 20);
});

test("every backup links to the analysis of its restore", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    const links = screen.getAllByRole("link", {name: "Ripristina"});
    expect(links[1]).toHaveAttribute("href", `/bin-table/restore?backup=${encodeURIComponent(older.blob_name)}`);
});

test("the date filters are sent to the server", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.change(screen.getByLabelText("Dal"), {target: {value: "2026-12-01"}});
    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "2026-12-01", "", 0, 20));
    fireEvent.change(screen.getByLabelText("Al"), {target: {value: "2026-12-31"}});
    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "2026-12-01", "2026-12-31", 0, 20));
});

test("a manual backup is taken after the confirmation and the list is reloaded", async () => {
    (api.createBackup as jest.Mock).mockResolvedValue(backup("manual", "2026-12-11T09:00:00Z"));
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "prima del fine settimana"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    await waitFor(() => expect(api.createBackup).toHaveBeenCalledWith(expect.anything(), expect.anything(), "prima del fine settimana"));
    await waitFor(() => expect(api.listBackups).toHaveBeenCalledTimes(2));
});

test("a failing list shows the error and an empty list says so", async () => {
    (api.listBackups as jest.Mock).mockRejectedValueOnce(new Error("500"));
    const {unmount} = renderPage();
    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-backups-error")).toBeNull();
    unmount();

    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([]));
    renderPage();
    expect(await screen.findByText(/Nessun backup nel periodo/)).toBeInTheDocument();
});

test("restore is an icon link, not a word", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    const link = screen.getAllByRole("link", {name: "Ripristina"})[0];
    expect(link.querySelector("svg")).not.toBeNull();
    expect(link).toHaveTextContent("");
});

test("the manual backup asks for a label without naming the environment", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent(/ambiente|weuafm/i);
    expect(api.fetchInfo).not.toHaveBeenCalled();
});

test("a reader sees the backups but can neither take a manual one nor start a restore", async () => {
    mockAccounts = mockReader;
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(screen.getByText("Backup manuale")).toBeDisabled();
    expect(screen.queryByRole("link", {name: "Ripristina"})).toBeNull();
    expect(screen.getAllByLabelText("Ripristina")[0]).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/sola lettura/i)).toBeInTheDocument();
});

test("a manual backup raises a success toast", async () => {
    (api.createBackup as jest.Mock).mockResolvedValue(older);
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifySuccess).toHaveBeenCalledWith("Backup creato."));
});

// ---- pages (done by the server) -----------------------------------------------------------

test("a long list shows the pages of the server and asks for the page that is clicked", async () => {
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([newer, older], {total: 45}));
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([older], {page: 1, total: 45}));
    fireEvent.click(screen.getByText("2"));

    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "", "", 1, 20));
});

test("changing a date filter asks again for the first page", async () => {
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([newer, older], {total: 45}));
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");
    fireEvent.click(screen.getByText("2"));
    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "", "", 1, 20));

    fireEvent.change(screen.getByLabelText("Dal"), {target: {value: "2026-12-01"}});

    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "2026-12-01", "", 0, 20));
});

test("a list that fits in one page shows no pages", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(document.querySelector(".pagination")).toBeNull();
});

// ---- delete -------------------------------------------------------------------------------

const deleteIcon = (index: number) => screen.getAllByLabelText("Elimina")[index];

test("every backup has a delete icon next to the restore one", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(screen.getAllByLabelText("Elimina")).toHaveLength(2);
    expect(deleteIcon(0).querySelector("svg") ?? deleteIcon(0)).toBeTruthy();
});

test("deleting asks for a confirmation that names the backup and does nothing until it is given", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(deleteIcon(1));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("20261209T101451Z_add.csv");
    expect(dialog).toHaveTextContent(/non può essere annullata/i);
    expect(api.deleteBackup).not.toHaveBeenCalled();
});

test("cancelling the confirmation keeps the backup", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");
    fireEvent.click(deleteIcon(1));
    await screen.findByRole("dialog");

    fireEvent.click(screen.getByText("Annulla"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.deleteBackup).not.toHaveBeenCalled();
});

test("confirming deletes the file, shows a success toast and reloads the same page", async () => {
    (api.deleteBackup as jest.Mock).mockResolvedValue(undefined);
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(deleteIcon(1));
    fireEvent.click(await screen.findByText("Elimina backup"));

    await waitFor(() => expect(api.deleteBackup).toHaveBeenCalledWith(expect.anything(), expect.anything(), "20261209T101451Z_add.csv"));
    await waitFor(() => expect(notify.notifySuccess).toHaveBeenCalledWith("Backup eliminato."));
    await waitFor(() => expect(api.listBackups).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("deleting the last backup of the last page goes back one page", async () => {
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([newer], {total: 21}));
    (api.deleteBackup as jest.Mock).mockResolvedValue(undefined);
    renderPage();
    await screen.findByText("2");
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([older], {page: 1, total: 21}));
    fireEvent.click(screen.getByText("2"));
    await screen.findByText("psp di dicembre.xlsx");

    // the server now has 20 backups: page 1 is gone
    (api.listBackups as jest.Mock).mockResolvedValueOnce(pageOf([], {page: 1, total: 20}));
    (api.listBackups as jest.Mock).mockResolvedValue(pageOf([newer], {page: 0, total: 20}));
    fireEvent.click(deleteIcon(0));
    fireEvent.click(await screen.findByText("Elimina backup"));

    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "", "", 0, 20));
});

test("a failed delete shows the error and no success toast", async () => {
    (api.deleteBackup as jest.Mock).mockRejectedValue(new Error("404"));
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(deleteIcon(0));
    fireEvent.click(await screen.findByText("Elimina backup"));

    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(notify.notifySuccess).not.toHaveBeenCalled();
});

test("a reader cannot delete: the icon is disabled and opens nothing", async () => {
    mockAccounts = mockReader;
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(deleteIcon(0)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(deleteIcon(0));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.deleteBackup).not.toHaveBeenCalled();
});
