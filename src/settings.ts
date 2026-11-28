import * as vscode from 'vscode';
import { createTableConfig, createWriterOptions, type TableConfig, type WriterOptions } from './core';

/**
 * The section of the settings of the extension, as in `simisFormatter.preserveQuotes`.
 */
const SECTION = 'simisFormatter';

/**
 * Reads the writer options for `document` from the `simisFormatter` settings that apply to the document, including folder and language settings.
 * The indentation comes from these settings too, as in SimisSharp, not from the indentation of the editor.
 * A setting whose value has the wrong type, which settings.json allows, is replaced by its default.
 * @param document The document to format.
 * @returns The writer options.
 */
export function getWriterOptions(document: vscode.TextDocument): WriterOptions {
    const settings = vscode.workspace.getConfiguration(SECTION, document);
    const defaults = createWriterOptions();

    return createWriterOptions({
        indentSize: getIndentSize(settings, defaults.indentSize),
        indentCharacter: getIndentCharacter(settings, defaults.indentCharacter),
        preserveQuotes: getBoolean(settings, 'preserveQuotes', defaults.preserveQuotes),
        preserveComments: getBoolean(settings, 'preserveComments', defaults.preserveComments),
        preserveCommentPosition: getBoolean(settings, 'preserveCommentPosition', defaults.preserveCommentPosition),
        preserveEmptyLines: getBoolean(settings, 'preserveEmptyLines', defaults.preserveEmptyLines),
        collapseEmptyLines: getBoolean(settings, 'collapseEmptyLines', defaults.collapseEmptyLines),
        ignoreCase: getBoolean(settings, 'ignoreCase', defaults.ignoreCase),
        inline: getArray(settings, 'inline').filter((path): path is string => typeof path === 'string'),
        table: getArray(settings, 'table').flatMap(toTableConfig),
    });
}

/**
 * Reads the `simisFormatter.indentSize` setting.
 * @param settings The settings of the extension.
 * @param fallback The value used when the setting is not a whole number of 0 or more.
 * @returns The number of indent characters per level, or `fallback`.
 */
function getIndentSize(settings: vscode.WorkspaceConfiguration, fallback: number): number {
    const value: unknown = settings.get('indentSize');
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}

/**
 * Reads the `simisFormatter.indentCharacter` setting.
 * @param settings The settings of the extension.
 * @param fallback The value used when the setting is not text of one UTF-16 code unit, which SimisSharp's `char` holds.
 * @returns The indent character, or `fallback`.
 */
function getIndentCharacter(settings: vscode.WorkspaceConfiguration, fallback: string): string {
    const value: unknown = settings.get('indentCharacter');
    return typeof value === 'string' && value.length === 1 ? value : fallback;
}

/**
 * Reads a setting that holds true or false.
 * @param settings The settings of the extension.
 * @param key The name of the setting within the section.
 * @param fallback The value used when the setting is not a boolean.
 * @returns The value of the setting, or `fallback`.
 */
function getBoolean(settings: vscode.WorkspaceConfiguration, key: string, fallback: boolean): boolean {
    const value: unknown = settings.get(key);
    return typeof value === 'boolean' ? value : fallback;
}

/**
 * Reads a setting that holds a list.
 * @param settings The settings of the extension.
 * @param key The name of the setting within the section.
 * @returns The items of the list, which are not checked yet, or an empty list when the setting is not a list.
 */
function getArray(settings: vscode.WorkspaceConfiguration, key: string): unknown[] {
    const value: unknown = settings.get(key);
    return Array.isArray(value) ? value : [];
}

/**
 * Turns an entry of the `simisFormatter.table` setting into a table configuration.
 * An entry without a `name` and `columns` text is left out, and any other property with the wrong type gets its default.
 * @param entry An item of the setting.
 * @returns The table configuration, or no configuration when the entry is left out.
 */
function toTableConfig(entry: unknown): TableConfig[] {
    if (typeof entry !== 'object' || entry === null) {
        return [];
    }

    const { name, columns, columnSeparator, offset, fixedWidth } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || typeof columns !== 'string') {
        return [];
    }

    return [
        createTableConfig({
            name,
            columns,
            ...(typeof columnSeparator === 'string' && { columnSeparator }),
            ...(typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 && { offset }),
            ...(typeof fixedWidth === 'boolean' && { fixedWidth }),
        }),
    ];
}
