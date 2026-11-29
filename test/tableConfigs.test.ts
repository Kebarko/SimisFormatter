import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTableConfig } from '../src/core';
import { isCompleteTableConfig, readTableConfigs, toTableSetting } from '../src/tableConfigs';

/**
 * Reads the default value of the `simisFormatter.table` setting from package.json.
 */
function readDefaultTableSetting(): unknown {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
        contributes: { configuration: { properties: Record<string, { default: unknown }> } };
    };
    return manifest.contributes.configuration.properties['simisFormatter.table'].default;
}

describe('readTableConfigs', () => {
    it('reads the entries of the setting with the defaults of SimisSharp', () => {
        // Arrange
        const value = [{ name: 'ThrottleRPMTab', columns: '2', fixedWidth: true }];

        // Act
        const actual = readTableConfigs(value);

        // Assert
        expect(actual).toEqual([{ name: 'ThrottleRPMTab', columns: '2', columnSeparator: ' ', offset: 0, fixedWidth: true }]);
    });

    it('leaves out entries without a name and columns text', () => {
        // Arrange
        const value = [{ name: 'Briefing' }, { columns: '2' }, { name: 'Friction', columns: 5 }, 'Description', null, { name: 'Table', columns: '../[2]' }];

        // Act
        const actual = readTableConfigs(value);

        // Assert
        expect(actual.map((config) => config.name)).toEqual(['Table']);
    });

    it('gives the properties with the wrong type their default', () => {
        // Arrange
        const value = [{ name: 'CurvePoints/*', columns: '2', columnSeparator: 1, offset: -1, fixedWidth: 'yes' }];

        // Act
        const actual = readTableConfigs(value);

        // Assert
        expect(actual).toEqual([createTableConfig({ name: 'CurvePoints/*', columns: '2' })]);
    });

    it('reads a value that is not a list as no entries', () => {
        // Act
        const actual = readTableConfigs({ name: 'ThrottleRPMTab', columns: '2' });

        // Assert
        expect(actual).toEqual([]);
    });
});

describe('toTableSetting', () => {
    it('writes only the properties that differ from the defaults', () => {
        // Arrange
        const configs = [
            createTableConfig({ name: 'ThrottleRPMTab', columns: '2', fixedWidth: true }),
            createTableConfig({ name: 'CurvePoints/*', columns: '2', columnSeparator: '\t', offset: 1 }),
        ];

        // Act
        const actual = toTableSetting(configs);

        // Assert
        expect(actual).toEqual([
            { name: 'ThrottleRPMTab', columns: '2', fixedWidth: true },
            { name: 'CurvePoints/*', columns: '2', columnSeparator: '\t', offset: 1 },
        ]);
    });

    it('writes the default list so that it reads as the same entries', () => {
        // Arrange
        const configs = readTableConfigs(readDefaultTableSetting());

        // Act
        const actual = readTableConfigs(toTableSetting(configs));

        // Assert
        expect(configs.length).toBeGreaterThan(0);
        expect(actual).toEqual(configs);
    });
});

describe('isCompleteTableConfig', () => {
    it.each([
        ['ThrottleRPMTab', '2', true],
        ['', '2', false],
        ['ThrottleRPMTab', '', false],
        ['', '', false],
    ])('tells whether the path "%s" and the columns "%s" make a complete entry', (name, columns, expected) => {
        // Arrange
        const config = createTableConfig({ name, columns });

        // Act
        const actual = isCompleteTableConfig(config);

        // Assert
        expect(actual).toBe(expected);
    });
});
