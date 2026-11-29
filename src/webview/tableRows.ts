import type { TableConfig } from '../core';
import { isCompleteTableConfig } from '../tableConfigs';

/**
 * The kinds of column separator the table editor offers. Spaces and tabs cannot be seen in a text field, so the common separators are chosen
 * from a list, and only other text is typed.
 */
export type SeparatorKind = 'space' | 'tab' | 'none' | 'custom';

/**
 * The separators of the kinds that are chosen from the list.
 */
export const SEPARATORS: Readonly<Record<Exclude<SeparatorKind, 'custom'>, string>> = {
    space: ' ',
    tab: '\t',
    none: '',
};

/**
 * The largest offset, the largest value of a 32-bit integer, which SimisSharp's `Offset` holds.
 */
const MAX_OFFSET = 2147483647;

/**
 * An entry of the table setting as the table editor edits it, with the text of its fields.
 */
export interface TableRow {
    /**
     * Path of the blocks.
     */
    name: string;

    /**
     * Number of columns, or a path from the block to the value that holds the number.
     */
    columns: string;

    /**
     * Kind of column separator.
     */
    separatorKind: SeparatorKind;

    /**
     * Text between columns when the kind is `custom`.
     */
    customSeparator: string;

    /**
     * Text of the offset field.
     */
    offset: string;

    /**
     * Whether values are padded so that the columns line up.
     */
    fixedWidth: boolean;
}

/**
 * Finds the kind of a column separator.
 * @param separator The text between columns.
 * @returns The kind whose separator is `separator`, or `custom` for any other text.
 */
export function getSeparatorKind(separator: string): SeparatorKind {
    for (const kind of ['space', 'tab', 'none'] as const) {
        if (SEPARATORS[kind] === separator) {
            return kind;
        }
    }
    return 'custom';
}

/**
 * Tells whether a text is a kind of column separator, such as the value of the list of kinds.
 * @param value The text.
 * @returns True when `value` is a kind.
 */
export function isSeparatorKind(value: string): value is SeparatorKind {
    return value === 'space' || value === 'tab' || value === 'none' || value === 'custom';
}

/**
 * Creates the row of a table configuration, or an empty row for a new entry.
 * @param config The table configuration, or nothing for a new entry.
 * @returns The row.
 */
export function createTableRow(config?: TableConfig): TableRow {
    if (config === undefined) {
        return { name: '', columns: '', separatorKind: 'space', customSeparator: '', offset: '0', fixedWidth: false };
    }

    const separatorKind = getSeparatorKind(config.columnSeparator);
    return {
        name: config.name,
        columns: config.columns,
        separatorKind,
        customSeparator: separatorKind === 'custom' ? config.columnSeparator : '',
        offset: String(config.offset),
        fixedWidth: config.fixedWidth,
    };
}

/**
 * Reads the offset field.
 * @param text The text of the field.
 * @returns The offset, or undefined when the text is not a whole number from 0 to the largest 32-bit integer.
 */
function parseOffset(text: string): number | undefined {
    if (!/^[0-9]+$/.test(text)) {
        return undefined;
    }
    const offset = Number(text);
    return offset <= MAX_OFFSET ? offset : undefined;
}

/**
 * Creates the table configuration of a row.
 * @param row The row.
 * @returns The table configuration, or undefined when the row has a problem (see {@link getRowProblem}) and is therefore not saved.
 */
export function getTableConfig(row: TableRow): TableConfig | undefined {
    const offset = parseOffset(row.offset);
    if (offset === undefined) {
        return undefined;
    }

    const config: TableConfig = {
        name: row.name,
        columns: row.columns,
        columnSeparator: row.separatorKind === 'custom' ? row.customSeparator : SEPARATORS[row.separatorKind],
        offset,
        fixedWidth: row.fixedWidth,
    };
    return isCompleteTableConfig(config) ? config : undefined;
}

/**
 * A field of a row that can keep the row from being saved.
 */
export type RowField = 'name' | 'columns' | 'offset';

/**
 * Finds the fields that keep a row from being saved: an empty path or columns, or an offset that is not a whole number of 0 or more.
 * @param row The row.
 * @returns The fields, or none when the row can be saved.
 */
export function getInvalidFields(row: TableRow): RowField[] {
    const fields: RowField[] = [];
    if (row.name.length === 0) {
        fields.push('name');
    }
    if (row.columns.length === 0) {
        fields.push('columns');
    }
    if (parseOffset(row.offset) === undefined) {
        fields.push('offset');
    }
    return fields;
}

/**
 * Describes what keeps a row from being saved (see {@link getInvalidFields}).
 * @param row The row.
 * @returns A message in full sentences, or undefined when the row can be saved.
 */
export function getRowProblem(row: TableRow): string | undefined {
    const fields = getInvalidFields(row);
    if (fields.length === 0) {
        return undefined;
    }

    const sentences: string[] = [];
    if (fields.includes('name') && fields.includes('columns')) {
        sentences.push('Enter a path and the columns.');
    } else if (fields.includes('name')) {
        sentences.push('Enter a path.');
    } else if (fields.includes('columns')) {
        sentences.push('Enter the columns.');
    }
    if (fields.includes('offset')) {
        sentences.push('Enter an offset that is a whole number of 0 or more.');
    }
    sentences.push('The entry is not saved until then.');
    return sentences.join(' ');
}

/**
 * Writes table configurations as text that is the same for the same configurations, whatever the order of their properties,
 * to tell whether the entries changed.
 * @param configs The table configurations.
 * @returns The text.
 */
export function serializeTableConfigs(configs: readonly TableConfig[]): string {
    return JSON.stringify(configs.map((config) => [config.name, config.columns, config.columnSeparator, config.offset, config.fixedWidth]));
}
