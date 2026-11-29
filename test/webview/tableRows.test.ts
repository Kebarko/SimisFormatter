import { describe, expect, it } from 'vitest';
import { createTableConfig } from '../../src/core';
import { createTableRow, getRowProblem, getSeparatorKind, getTableConfig, serializeTableConfigs, type TableRow } from '../../src/webview/tableRows';

/**
 * Creates a row that can be saved, with the fields given in `fields` replaced.
 * @param fields The fields that differ.
 * @returns The row.
 */
function row(fields: Partial<TableRow> = {}): TableRow {
    return { name: 'ThrottleRPMTab', columns: '2', separatorKind: 'space', customSeparator: '', offset: '0', fixedWidth: false, ...fields };
}

describe('getSeparatorKind', () => {
    it.each([
        [' ', 'space'],
        ['\t', 'tab'],
        ['', 'none'],
        [', ', 'custom'],
        ['  ', 'custom'],
    ])('finds the kind of the separator %j', (separator, expected) => {
        // Act
        const actual = getSeparatorKind(separator);

        // Assert
        expect(actual).toBe(expected);
    });
});

describe('createTableRow', () => {
    it('creates the row of a table configuration', () => {
        // Arrange
        const config = createTableConfig({ name: 'CurvePoints/*', columns: '2', columnSeparator: '\t', offset: 1, fixedWidth: true });

        // Act
        const actual = createTableRow(config);

        // Assert
        expect(actual).toEqual({ name: 'CurvePoints/*', columns: '2', separatorKind: 'tab', customSeparator: '', offset: '1', fixedWidth: true });
    });

    it('keeps a separator that is not in the list as other text', () => {
        // Arrange
        const config = createTableConfig({ name: 'Table', columns: '../[2]', columnSeparator: ', ' });

        // Act
        const actual = createTableRow(config);

        // Assert
        expect(actual.separatorKind).toBe('custom');
        expect(actual.customSeparator).toBe(', ');
    });

    it('creates an empty row for a new entry, with the defaults of SimisSharp', () => {
        // Act
        const actual = createTableRow();

        // Assert
        expect(actual).toEqual({ name: '', columns: '', separatorKind: 'space', customSeparator: '', offset: '0', fixedWidth: false });
    });
});

describe('getTableConfig', () => {
    it('creates the table configuration of a row', () => {
        // Arrange
        const input = row({ separatorKind: 'custom', customSeparator: ' | ', offset: '1', fixedWidth: true });

        // Act
        const actual = getTableConfig(input);

        // Assert
        expect(actual).toEqual({ name: 'ThrottleRPMTab', columns: '2', columnSeparator: ' | ', offset: 1, fixedWidth: true });
    });

    it.each([
        ['an empty path', { name: '' }],
        ['empty columns', { columns: '' }],
        ['an empty offset', { offset: '' }],
        ['a negative offset', { offset: '-1' }],
        ['an offset with a fraction', { offset: '1.5' }],
        ['an offset larger than a 32-bit integer', { offset: '2147483648' }],
    ])('does not save a row with %s', (_description, fields: Partial<TableRow>) => {
        // Act
        const actual = getTableConfig(row(fields));

        // Assert
        expect(actual).toBeUndefined();
    });
});

describe('getRowProblem', () => {
    it.each([
        [{}, undefined],
        [{ name: '', columns: '' }, 'Enter a path and the columns. The entry is not saved until then.'],
        [{ name: '' }, 'Enter a path. The entry is not saved until then.'],
        [{ columns: '' }, 'Enter the columns. The entry is not saved until then.'],
        [{ offset: 'x' }, 'Enter an offset that is a whole number of 0 or more. The entry is not saved until then.'],
        [
            { name: '', offset: '' },
            'Enter a path. Enter an offset that is a whole number of 0 or more. The entry is not saved until then.',
        ],
    ])('describes what keeps the row %j from being saved', (fields: Partial<TableRow>, expected) => {
        // Act
        const actual = getRowProblem(row(fields));

        // Assert
        expect(actual).toBe(expected);
    });
});

describe('serializeTableConfigs', () => {
    it('writes the same text whatever the order of the properties', () => {
        // Arrange
        const created = createTableConfig({ name: 'ThrottleRPMTab', columns: '2' });
        const literal = { name: 'ThrottleRPMTab', columns: '2', columnSeparator: ' ', offset: 0, fixedWidth: false };

        // Act
        const actual = serializeTableConfigs([created]);

        // Assert
        expect(actual).toBe(serializeTableConfigs([literal]));
    });
});
