// Imported from the module instead of the index of the core, so that the script of the table editor, which uses this file, does not bundle the parser.
import { createTableConfig, type TableConfig } from './core/options';

/**
 * An entry of the `simisFormatter.table` setting as it is written to settings.json, where a property with its default value is left out.
 */
export interface TableSettingEntry {
    /**
     * Path of the blocks.
     */
    name: string;

    /**
     * Number of columns, or a path from the block to the value that holds the number.
     */
    columns: string;

    /**
     * Text between columns, when it is not the default.
     */
    columnSeparator?: string;

    /**
     * Number of values written before the table, when it is not the default.
     */
    offset?: number;

    /**
     * Whether values are padded so that the columns line up, when it is not the default.
     */
    fixedWidth?: boolean;
}

/**
 * Reads the value of the `simisFormatter.table` setting.
 * An entry without a `name` and `columns` text is left out, and any other property with the wrong type gets its default.
 * @param value The value of the setting, which settings.json allows to have any type.
 * @returns The table configurations, or none when the value is not a list.
 */
export function readTableConfigs(value: unknown): TableConfig[] {
    return Array.isArray(value) ? value.flatMap(toTableConfig) : [];
}

/**
 * Turns an entry of the `simisFormatter.table` setting into a table configuration.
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

/**
 * Turns table configurations into the value of the `simisFormatter.table` setting, leaving out the properties that have their default value.
 * @param configs The table configurations.
 * @returns The entries to write to settings.json.
 */
export function toTableSetting(configs: readonly TableConfig[]): TableSettingEntry[] {
    const defaults = createTableConfig({ name: '', columns: '' });
    return configs.map(({ name, columns, columnSeparator, offset, fixedWidth }) => ({
        name,
        columns,
        ...(columnSeparator !== defaults.columnSeparator && { columnSeparator }),
        ...(offset !== defaults.offset && { offset }),
        ...(fixedWidth !== defaults.fixedWidth && { fixedWidth }),
    }));
}

/**
 * Tells whether a table configuration has a path and columns, which the table editor requires before it saves the entry.
 * @param config The table configuration.
 * @returns True when neither the path nor the columns are empty.
 */
export function isCompleteTableConfig(config: TableConfig): boolean {
    return config.name.length > 0 && config.columns.length > 0;
}
