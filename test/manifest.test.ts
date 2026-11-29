import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createWriterOptions } from '../src/core';

/**
 * A setting contributed in package.json.
 */
interface Setting {
    type: string;
    default: unknown;
    markdownDescription?: string;
}

/**
 * A command contributed in package.json.
 */
interface Command {
    command: string;
    title: string;
}

/**
 * The parts of package.json that the tests read.
 */
interface Manifest {
    activationEvents?: string[];
    capabilities?: {
        untrustedWorkspaces?: {
            supported?: boolean | 'limited';
        };
    };
    contributes: {
        commands?: Command[];
        configuration: {
            properties: Record<string, Setting>;
        };
    };
}

/**
 * Reads package.json.
 */
function readManifest(): Manifest {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as Manifest;
}

/**
 * The contributed settings by name without the `simisFormatter.` prefix.
 */
function readSettings(): Map<string, Setting> {
    const properties = readManifest().contributes.configuration.properties;
    return new Map(Object.entries(properties).map(([key, setting]) => [key.replace(/^simisFormatter\./, ''), setting]));
}

describe('package.json', () => {
    it('has a setting for every writer option', () => {
        // Arrange
        const options = Object.keys(createWriterOptions());

        // Act
        const settings = [...readSettings().keys()];

        // Assert
        expect(settings.sort()).toEqual(options.sort());
    });

    it('gives the settings that are not lists the defaults of SimisSharp', () => {
        // Arrange
        const defaults: Record<string, unknown> = { ...createWriterOptions() };

        // Act
        const values = [...readSettings()].filter(([, setting]) => setting.type !== 'array');

        // Assert
        expect(values.map(([key]) => key)).toEqual(expect.arrayContaining(['indentSize', 'indentCharacter', 'preserveQuotes']));
        for (const [key, setting] of values) {
            expect(setting.default, key).toBe(defaults[key]);
        }
    });

    it('contributes the command that opens the table editor, and links it from the table setting', () => {
        // Arrange
        const manifest = readManifest();

        // Act
        const commands = (manifest.contributes.commands ?? []).map((command) => command.command);
        const description = readSettings().get('table')?.markdownDescription;

        // Assert
        expect(commands).toContain('simisFormatter.editTable');
        expect(description).toContain('(command:simisFormatter.editTable)');
    });

    it('starts the extension when a SIMIS document is opened', () => {
        // Arrange
        const manifest = readManifest();

        // Act
        const activationEvents = manifest.activationEvents ?? [];

        // Assert
        // VS Code adds onLanguage:simis by itself only for a language with a configuration file, which the language simis does not have.
        expect(activationEvents).toContain('onLanguage:simis');
    });

    it('supports untrusted workspaces, so that VS Code keeps the extension on in Restricted Mode', () => {
        // Arrange
        const manifest = readManifest();

        // Act
        const supported = manifest.capabilities?.untrustedWorkspaces?.supported;

        // Assert
        expect(supported).toBe(true);
    });
});
