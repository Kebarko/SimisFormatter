import type { TableConfig } from './core';

/**
 * A place where the table editor can save the `simisFormatter.table` setting: User, Workspace or Folder settings.
 */
export interface TableEditorTarget {
    /**
     * Identifies the place in messages: `user`, `workspace`, or `folder:` followed by the URI of a workspace folder.
     */
    id: string;

    /**
     * Name of the place in the list of places, such as `User`.
     */
    label: string;

    /**
     * Name of the place within a sentence, such as `User settings`.
     */
    description: string;
}

/**
 * What the table editor shows: the places where the setting can be saved, the selected place, and the entries that apply there.
 */
export interface TableEditorState {
    /**
     * Places where the setting can be saved.
     */
    targets: TableEditorTarget[];

    /**
     * Identifier of the selected place.
     */
    target: string;

    /**
     * Entries of the setting in the selected place or, when it is not set there, the entries that apply there instead.
     */
    entries: TableConfig[];

    /**
     * True when the setting is set in the selected place.
     */
    isSet: boolean;

    /**
     * Where the entries come from when the setting is not set in the selected place, such as `the default list`, written to be used within a sentence.
     */
    inheritedFrom: string;

    /**
     * Places that also set the setting and take precedence over the selected place, written to be used within a sentence.
     */
    overriddenBy: string[];
}

/**
 * Message from the extension that tells the table editor what to show.
 */
export interface ShowMessage {
    /**
     * Kind of message.
     */
    type: 'show';

    /**
     * What to show.
     */
    state: TableEditorState;
}

/**
 * Message from the table editor to the extension: the page is ready to show the setting, another place is selected,
 * the entries are saved, or the setting is removed from a place.
 */
export type TableEditorRequest =
    | { type: 'ready' }
    | { type: 'selectTarget'; target: string }
    | { type: 'save'; target: string; entries: TableConfig[] }
    | { type: 'reset'; target: string };
