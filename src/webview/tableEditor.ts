// The script of the table editor, which runs in the webview. It builds the form with the DOM and never as HTML,
// so that no value of the setting, which a workspace can set, can add markup or scripts to the page.
import type { TableConfig } from '../core';
import type { ShowMessage, TableEditorRequest, TableEditorState } from '../tableEditorProtocol';
import { createTableRow, getInvalidFields, getRowProblem, getTableConfig, isSeparatorKind, serializeTableConfigs, type TableRow } from './tableRows';

/**
 * The API that VS Code gives the script of a webview.
 */
interface VsCodeApi {
    /**
     * Sends a message to the extension.
     * @param message The message.
     */
    postMessage(message: TableEditorRequest): void;
}

/**
 * Returns the API that VS Code gives the script of a webview. It can be called only once.
 */
declare function acquireVsCodeApi(): VsCodeApi;

/**
 * The API that sends messages to the extension.
 */
const vscode = acquireVsCodeApi();

/**
 * How long to wait after the last key press before the entries are saved, in milliseconds.
 */
const SAVE_DELAY = 300;

/**
 * A part of a row that can get the focus after the rows are drawn again.
 */
type FocusPart = 'name' | 'up' | 'down' | 'remove';

/**
 * The list of places where the setting is saved.
 */
const targetSelect = getElement('target', HTMLSelectElement);

/**
 * The button that removes the setting from the selected place.
 */
const resetButton = getElement('reset', HTMLButtonElement);

/**
 * The text that tells where the entries come from and where they are saved.
 */
const statusText = getElement('status', HTMLParagraphElement);

/**
 * The text that tells which places take precedence over the selected place.
 */
const noticeText = getElement('notice', HTMLParagraphElement);

/**
 * The body of the table of entries.
 */
const entriesBody = getElement('entries', HTMLTableSectionElement);

/**
 * The text shown when there are no entries.
 */
const emptyText = getElement('empty', HTMLParagraphElement);

/**
 * The button that adds an entry.
 */
const addButton = getElement('add', HTMLButtonElement);

/**
 * What the extension last told the form to show, or undefined before its first message.
 */
let state: TableEditorState | undefined;

/**
 * The entries as they are being edited.
 */
let rows: TableRow[] = [];

/**
 * The entries last saved or received from the extension (see {@link serializeTableConfigs}), to save only when they change.
 */
let savedEntries = '';

/**
 * The timer that saves the entries after the last key press.
 */
let saveTimer: number | undefined;

/**
 * Finds an element of the page.
 * @param id The identifier of the element.
 * @param type The class the element must have.
 * @returns The element.
 */
function getElement<T extends HTMLElement>(id: string, type: new () => T): T {
    const element = document.getElementById(id);
    if (!(element instanceof type)) {
        throw new Error(`The page has no element ${id}.`);
    }
    return element;
}

/**
 * Joins words into a list for a sentence, as in `a, b and c`.
 * @param words The words.
 * @returns The list.
 */
function joinWords(words: readonly string[]): string {
    return words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * Draws the places, the reset button and the texts above the entries.
 */
function renderHeader(): void {
    if (state === undefined) {
        return;
    }

    targetSelect.replaceChildren(...state.targets.map((target) => new Option(target.label, target.id)));
    targetSelect.value = state.target;
    renderStatus();
}

/**
 * Draws the reset button and the texts above the entries, which change when the entries are first saved in a place.
 */
function renderStatus(): void {
    if (state === undefined) {
        return;
    }

    const current = state;
    const place = current.targets.find((target) => target.id === current.target)?.description ?? 'these settings';
    resetButton.hidden = !current.isSet;
    resetButton.title = `Remove the setting from ${place}, so that ${current.inheritedFrom} applies`;
    statusText.textContent = current.isSet
        ? `The entries are saved in ${place} as you change them.`
        : `The setting is not set in ${place}, so ${current.inheritedFrom} applies. When you change an entry, the whole list is saved in ${place}.`;

    noticeText.hidden = current.overriddenBy.length === 0;
    noticeText.textContent = `The setting is also set in ${joinWords(current.overriddenBy)}, which take precedence over ${place}.`;
}

/**
 * Draws the whole form.
 * @param focus The row and the part of it to focus afterwards, or nothing to leave the focus alone.
 */
function render(focus?: { index: number; part: FocusPart }): void {
    renderHeader();
    entriesBody.replaceChildren(...rows.flatMap((row, index) => renderRow(row, index)));
    emptyText.hidden = rows.length > 0;
    if (focus !== undefined) {
        applyFocus(focus.index, focus.part);
    }
}

/**
 * Draws an entry: a table row with its fields and buttons, followed by a row that tells what keeps the entry from being saved.
 * @param row The entry.
 * @param index The position of the entry, from 0.
 * @returns The two table rows.
 */
function renderRow(row: TableRow, index: number): HTMLTableRowElement[] {
    const number = index + 1;
    const problemId = `problem-${index}`;

    const name = createInput('text', row.name, `Path of entry ${number}`, 'name', problemId);
    name.placeholder = 'Such as ThrottleRPMTab';
    name.addEventListener('input', () => {
        row.name = name.value;
        changed();
    });

    const columns = createInput('text', row.columns, `Columns of entry ${number}`, 'columns', problemId);
    columns.addEventListener('input', () => {
        row.columns = columns.value;
        changed();
    });

    const separator = document.createElement('select');
    separator.setAttribute('aria-label', `Separator of entry ${number}`);
    separator.append(new Option('Space', 'space'), new Option('Tab', 'tab'), new Option('Nothing', 'none'), new Option('Other text', 'custom'));
    separator.value = row.separatorKind;

    const customSeparator = createInput('text', row.customSeparator, `Separator text of entry ${number}`, 'separator');
    customSeparator.hidden = row.separatorKind !== 'custom';
    separator.addEventListener('change', () => {
        if (isSeparatorKind(separator.value)) {
            row.separatorKind = separator.value;
        }
        customSeparator.hidden = row.separatorKind !== 'custom';
        save();
    });
    customSeparator.addEventListener('input', () => {
        row.customSeparator = customSeparator.value;
        scheduleSave();
    });

    const offset = createInput('number', row.offset, `Offset of entry ${number}`, 'offset', problemId);
    offset.min = '0';
    offset.step = '1';
    offset.addEventListener('input', () => {
        row.offset = offset.value;
        changed();
    });

    const fixedWidth = createInput('checkbox', '', `Fixed width of entry ${number}`, 'fixed-width');
    fixedWidth.checked = row.fixedWidth;
    fixedWidth.addEventListener('change', () => {
        row.fixedWidth = fixedWidth.checked;
        save();
    });

    const up = createButton('↑', `Move entry ${number} up`, 'up', () => move(index, -1));
    up.disabled = index === 0;
    const down = createButton('↓', `Move entry ${number} down`, 'down', () => move(index, 1));
    down.disabled = index === rows.length - 1;
    const remove = createButton('✕', `Remove entry ${number}`, 'remove', () => removeRow(index));

    const entry = document.createElement('tr');
    entry.dataset.index = String(index);
    entry.append(
        createCell('number', String(number)),
        createCell('name', name),
        createCell('columns', columns),
        createCell('separator', separator, customSeparator),
        createCell('offset', offset),
        createCell('fixed-width', fixedWidth),
        createCell('actions', up, down, remove),
    );

    const problemCell = createCell('');
    problemCell.id = problemId;
    problemCell.colSpan = 7;
    const problemRow = document.createElement('tr');
    problemRow.className = 'problem';
    problemRow.append(problemCell);

    /**
     * Shows what keeps the entry from being saved, if anything.
     */
    const showProblem = (): void => {
        const invalid = getInvalidFields(row);
        name.setAttribute('aria-invalid', String(invalid.includes('name')));
        columns.setAttribute('aria-invalid', String(invalid.includes('columns')));
        offset.setAttribute('aria-invalid', String(invalid.includes('offset')));
        const problem = getRowProblem(row);
        problemCell.textContent = problem ?? '';
        problemRow.hidden = problem === undefined;
    };

    /**
     * Handles a key press in a field that can keep the entry from being saved.
     */
    const changed = (): void => {
        showProblem();
        scheduleSave();
    };

    // A text field fires `change` when it loses the focus, so the entries are saved without waiting for the timer.
    for (const field of [name, columns, customSeparator, offset]) {
        field.addEventListener('change', () => save());
    }

    showProblem();
    return [entry, problemRow];
}

/**
 * Creates a field of an entry.
 * @param type The type of the field, such as `text`.
 * @param value The text of the field.
 * @param label The name of the field for screen readers.
 * @param part The part of the entry, which is also the class of the field.
 * @param describedBy The identifier of the element that tells what is wrong with the field, if any.
 * @returns The field.
 */
function createInput(type: string, value: string, label: string, part: string, describedBy?: string): HTMLInputElement {
    const input = document.createElement('input');
    input.type = type;
    input.value = value;
    input.className = part;
    input.dataset.part = part;
    input.spellcheck = false;
    input.setAttribute('aria-label', label);
    if (describedBy !== undefined) {
        input.setAttribute('aria-describedby', describedBy);
    }
    return input;
}

/**
 * Creates a button of an entry.
 * @param text The text of the button.
 * @param label The name of the button for screen readers, also shown as a tooltip.
 * @param part The part of the entry.
 * @param onClick Runs when the button is clicked.
 * @returns The button.
 */
function createButton(text: string, label: string, part: FocusPart, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon';
    button.textContent = text;
    button.title = label;
    button.dataset.part = part;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
}

/**
 * Creates a table cell.
 * @param className The class of the cell, or an empty text for none.
 * @param children The content of the cell. Text is added as text, never as HTML.
 * @returns The cell.
 */
function createCell(className: string, ...children: (Node | string)[]): HTMLTableCellElement {
    const cell = document.createElement('td');
    if (className.length > 0) {
        cell.className = className;
    }
    cell.append(...children);
    return cell;
}

/**
 * Focuses a part of an entry. When the part is a button that is disabled, such as the up button of the first entry,
 * another button of the entry gets the focus.
 * @param index The position of the entry.
 * @param part The part to focus.
 */
function applyFocus(index: number, part: FocusPart): void {
    const entry = entriesBody.querySelector(`tr[data-index="${index}"]`);
    if (entry === null) {
        return;
    }

    const parts: FocusPart[] = [part, part === 'up' ? 'down' : 'up', 'remove'];
    for (const candidate of parts) {
        const element = entry.querySelector(`[data-part="${candidate}"]`);
        if (element instanceof HTMLElement && !(element instanceof HTMLButtonElement && element.disabled)) {
            element.focus();
            return;
        }
    }
}

/**
 * Moves an entry up or down. The order matters, because the first entry that matches a block is used.
 * @param index The position of the entry.
 * @param delta -1 to move it up, 1 to move it down.
 */
function move(index: number, delta: -1 | 1): void {
    const other = index + delta;
    if (other < 0 || other >= rows.length) {
        return;
    }

    [rows[index], rows[other]] = [rows[other], rows[index]];
    render({ index: other, part: delta < 0 ? 'up' : 'down' });
    save();
}

/**
 * Removes an entry.
 * @param index The position of the entry.
 */
function removeRow(index: number): void {
    rows.splice(index, 1);
    if (rows.length > 0) {
        render({ index: Math.min(index, rows.length - 1), part: 'remove' });
    } else {
        render();
        addButton.focus();
    }
    save();
}

/**
 * Saves the entries after a short delay, so that typing does not write the settings at every key press.
 */
function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(save, SAVE_DELAY);
}

/**
 * Saves the entries in the selected place when they changed. Entries that are not complete are left out (see {@link getTableConfig}).
 */
function save(): void {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
    if (state === undefined) {
        return;
    }

    const entries = rows.map((row) => getTableConfig(row)).filter((config): config is TableConfig => config !== undefined);
    const serialized = serializeTableConfigs(entries);
    if (serialized === savedEntries) {
        return;
    }

    savedEntries = serialized;
    state.isSet = true;
    vscode.postMessage({ type: 'save', target: state.target, entries });
    renderStatus();
}

/**
 * Tells whether a message from the extension tells the form what to show.
 * @param message The message.
 * @returns True for a `show` message.
 */
function isShowMessage(message: unknown): message is ShowMessage {
    return typeof message === 'object' && message !== null && (message as { type?: unknown }).type === 'show';
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (!isShowMessage(event.data)) {
        return;
    }

    const previous = state;
    state = event.data.state;
    const entries = serializeTableConfigs(state.entries);
    if (previous !== undefined && previous.target === state.target && entries === savedEntries) {
        // Only the places or the texts changed, so the entries, which may include some that are not complete, are not drawn again.
        renderHeader();
        return;
    }

    window.clearTimeout(saveTimer);
    saveTimer = undefined;
    rows = state.entries.map((config) => createTableRow(config));
    savedEntries = entries;
    render();
});

targetSelect.addEventListener('change', () => {
    // The pending changes are saved in the place selected before.
    const target = targetSelect.value;
    save();
    vscode.postMessage({ type: 'selectTarget', target });
});

resetButton.addEventListener('click', () => {
    save();
    if (state !== undefined) {
        vscode.postMessage({ type: 'reset', target: state.target });
    }
});

addButton.addEventListener('click', () => {
    rows.push(createTableRow());
    render({ index: rows.length - 1, part: 'name' });
});

vscode.postMessage({ type: 'ready' });
