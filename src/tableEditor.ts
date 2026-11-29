import * as vscode from 'vscode';
import { isCompleteTableConfig, readTableConfigs, toTableSetting } from './tableConfigs';
import type { ShowMessage, TableEditorState, TableEditorTarget } from './tableEditorProtocol';

/**
 * The section of the settings of the extension.
 */
const SECTION = 'simisFormatter';

/**
 * The name of the setting that the table editor changes, within the section.
 */
const KEY = 'table';

/**
 * The command that opens the table editor.
 */
const EDIT_TABLE_COMMAND = 'simisFormatter.editTable';

/**
 * The title of the table editor, shown on its tab.
 */
const TABLE_EDITOR_TITLE = 'SimisFormatter Table Settings';

/**
 * A place where the setting can be saved, with what VS Code needs to read and write it there.
 */
interface Target extends TableEditorTarget {
    /**
     * The settings file that VS Code writes for this place.
     */
    configurationTarget: vscode.ConfigurationTarget;

    /**
     * The workspace folder, for Folder settings.
     */
    folder?: vscode.WorkspaceFolder;
}

/**
 * Registers the command that opens the table editor.
 * @param extensionUri The folder of the extension, which holds the script and style sheet of the editor in `dist/`.
 * @returns The registration of the command.
 */
export function registerTableEditor(extensionUri: vscode.Uri): vscode.Disposable {
    return vscode.commands.registerCommand(EDIT_TABLE_COMMAND, () => TableEditorPanel.show(extensionUri));
}

/**
 * A form, shown in a webview, that edits the `simisFormatter.table` setting, which the Settings editor can edit only in settings.json.
 * The form saves the entries as they change, as the Settings editor does, in the User, Workspace or Folder settings selected in it.
 */
class TableEditorPanel {
    /**
     * The type of the webview, which identifies the table editor to VS Code.
     */
    private static readonly viewType = 'simisFormatter.tableEditor';

    /**
     * The open table editor. At most one is open at a time.
     */
    private static current: TableEditorPanel | undefined;

    /**
     * The webview panel that shows the form.
     */
    private readonly panel: vscode.WebviewPanel;

    /**
     * The event subscriptions, disposed with the panel.
     */
    private readonly disposables: vscode.Disposable[] = [];

    /**
     * The identifier of the selected place.
     */
    private targetId = 'user';

    /**
     * The number of writes of the setting that have not finished. Changes of the setting are not shown to the form while there are any,
     * because the form already has them, and the user may still be typing.
     */
    private pendingWrites = 0;

    /**
     * The state the form shows, as JSON, to tell whether a change of the settings changes what the form should show.
     */
    private shownState: string | undefined;

    /**
     * Opens the table editor, or shows it when it is already open.
     * @param extensionUri The folder of the extension.
     */
    static show(extensionUri: vscode.Uri): void {
        if (TableEditorPanel.current !== undefined) {
            TableEditorPanel.current.panel.reveal();
            return;
        }

        const panel = vscode.window.createWebviewPanel(TableEditorPanel.viewType, TABLE_EDITOR_TITLE, vscode.ViewColumn.Active, {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist')],
            // Keeps entries that are not complete yet, and are therefore not saved, when the user switches to another tab.
            retainContextWhenHidden: true,
        });
        TableEditorPanel.current = new TableEditorPanel(panel, extensionUri);
    }

    /**
     * Fills the panel with the form and starts listening to it and to changes of the settings.
     * @param panel The webview panel.
     * @param extensionUri The folder of the extension.
     */
    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
        this.panel = panel;
        panel.webview.html = getHtml(panel.webview, extensionUri);
        this.disposables.push(
            panel.onDidDispose(() => this.dispose()),
            panel.webview.onDidReceiveMessage((message: unknown) => this.receive(message)),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration(`${SECTION}.${KEY}`)) {
                    this.refresh();
                }
            }),
            vscode.workspace.onDidChangeWorkspaceFolders(() => this.refresh()),
        );
    }

    /**
     * Handles a message from the form. The message is checked, because it comes from a page.
     * @param message The message.
     */
    private receive(message: unknown): void {
        if (typeof message !== 'object' || message === null) {
            return;
        }

        const { type, target, entries } = message as Record<string, unknown>;
        if (type === 'ready') {
            this.post();
        } else if (type === 'selectTarget' && typeof target === 'string') {
            this.targetId = target;
            this.post();
        } else if (type === 'save' && typeof target === 'string') {
            void this.save(target, entries);
        } else if (type === 'reset' && typeof target === 'string') {
            void this.reset(target);
        }
    }

    /**
     * Reads what the form should show for the selected place. When the place no longer exists, such as a removed workspace folder,
     * User settings are selected.
     * @returns The state of the form.
     */
    private readState(): TableEditorState {
        const targets = getTargets();
        const target = targets.find((candidate) => candidate.id === this.targetId) ?? targets[0];
        this.targetId = target.id;
        return readState(target, targets);
    }

    /**
     * Sends the form what to show.
     * @param state The state of the form, or the state read from the settings when it is not given.
     */
    private post(state: TableEditorState = this.readState()): void {
        this.shownState = JSON.stringify(state);
        const message: ShowMessage = { type: 'show', state };
        void this.panel.webview.postMessage(message);
    }

    /**
     * Shows a change of the settings or of the workspace folders to the form, unless the change comes from the form itself.
     */
    private refresh(): void {
        if (this.pendingWrites > 0) {
            return;
        }

        const state = this.readState();
        if (JSON.stringify(state) !== this.shownState) {
            this.post(state);
        }
    }

    /**
     * Saves the entries of the form in a place. Entries that are not complete are left out, as the form does.
     * @param targetId The identifier of the place.
     * @param entries The entries, which are checked, because they come from a page.
     */
    private async save(targetId: string, entries: unknown): Promise<void> {
        const target = getTargets().find((candidate) => candidate.id === targetId);
        if (target === undefined) {
            return;
        }

        const configs = readTableConfigs(entries).filter(isCompleteTableConfig);
        if (await this.write(target, toTableSetting(configs)) && this.pendingWrites === 0) {
            // The form already shows the saved entries, so the change is only recorded.
            this.shownState = JSON.stringify(this.readState());
        }
    }

    /**
     * Removes the setting from a place, after the user confirms it, so that the entries of the place before it apply.
     * @param targetId The identifier of the place.
     */
    private async reset(targetId: string): Promise<void> {
        const targets = getTargets();
        const target = targets.find((candidate) => candidate.id === targetId);
        if (target === undefined) {
            return;
        }

        const { inheritedFrom } = readState(target, targets);
        const answer = await vscode.window.showWarningMessage(
            `Reset the table setting in ${target.description}?`,
            { modal: true, detail: `The entries are removed from ${target.description}, and ${inheritedFrom} applies instead.` },
            'Reset',
        );
        if (answer !== 'Reset') {
            return;
        }

        await this.write(target, undefined);
        if (this.pendingWrites === 0) {
            this.post();
        }
    }

    /**
     * Writes the setting to a place, and shows an error when VS Code cannot write it, for example because settings.json has an error.
     * @param target The place.
     * @param value The value of the setting, or undefined to remove it.
     * @returns True when the setting was written.
     */
    private async write(target: Target, value: unknown): Promise<boolean> {
        this.pendingWrites++;
        try {
            await vscode.workspace.getConfiguration(SECTION, target.folder?.uri).update(KEY, value, target.configurationTarget);
            return true;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`SimisFormatter could not save the table setting in ${target.description}. ${message}`);
            return false;
        } finally {
            this.pendingWrites--;
        }
    }

    /**
     * Stops listening when the panel is closed.
     */
    private dispose(): void {
        TableEditorPanel.current = undefined;
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
    }
}

/**
 * Lists the places where the setting can be saved, as the Settings editor does: User settings, Workspace settings when a folder or workspace is open,
 * and the settings of each folder of a workspace with several folders.
 * @returns The places, User settings first.
 */
function getTargets(): Target[] {
    const targets: Target[] = [{ id: 'user', label: 'User', description: 'User settings', configurationTarget: vscode.ConfigurationTarget.Global }];

    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length > 0) {
        targets.push({ id: 'workspace', label: 'Workspace', description: 'Workspace settings', configurationTarget: vscode.ConfigurationTarget.Workspace });
    }

    // A workspace file exists only for a workspace that can hold several folders. With a single folder open, the Workspace settings are the folder's settings.
    if (vscode.workspace.workspaceFile !== undefined) {
        for (const folder of folders) {
            targets.push({
                id: `folder:${folder.uri.toString()}`,
                label: `Folder: ${folder.name}`,
                description: `the settings of the folder ${folder.name}`,
                configurationTarget: vscode.ConfigurationTarget.WorkspaceFolder,
                folder,
            });
        }
    }

    return targets;
}

/**
 * Reads the setting in a place.
 * @param target The place.
 * @param targets All the places, to find those that also set the setting and take precedence.
 * @returns What the form should show.
 */
function readState(target: Target, targets: readonly Target[]): TableEditorState {
    const inspected = vscode.workspace.getConfiguration(SECTION, target.folder?.uri).inspect<unknown>(KEY);

    // The values of the setting from the lowest precedence to the highest, up to the selected place.
    const levels: { value: unknown; source: string }[] = [
        { value: inspected?.defaultValue, source: 'the default list' },
        { value: inspected?.globalValue, source: 'the list in User settings' },
    ];
    if (target.configurationTarget !== vscode.ConfigurationTarget.Global) {
        levels.push({ value: inspected?.workspaceValue, source: 'the list in Workspace settings' });
    }
    if (target.configurationTarget === vscode.ConfigurationTarget.WorkspaceFolder) {
        levels.push({ value: inspected?.workspaceFolderValue, source: `the list in ${target.description}` });
    }

    const own = levels[levels.length - 1];
    const inherited = levels.slice(0, -1).reverse().find((level) => level.value !== undefined) ?? levels[0];
    const isSet = own.value !== undefined;

    return {
        targets: targets.map(({ id, label, description }) => ({ id, label, description })),
        target: target.id,
        entries: readTableConfigs(isSet ? own.value : inherited.value),
        isSet,
        inheritedFrom: inherited.source,
        overriddenBy: getOverridingTargets(target, targets).map((overriding) => overriding.description),
    };
}

/**
 * Finds the places that also set the setting and take precedence over a place: Workspace settings over User settings,
 * and Folder settings over both.
 * @param target The place.
 * @param targets All the places.
 * @returns The places that set the setting and take precedence.
 */
function getOverridingTargets(target: Target, targets: readonly Target[]): Target[] {
    const precedence = (candidate: Target): number =>
        [vscode.ConfigurationTarget.Global, vscode.ConfigurationTarget.Workspace, vscode.ConfigurationTarget.WorkspaceFolder].indexOf(
            candidate.configurationTarget,
        );

    return targets.filter((candidate) => {
        if (precedence(candidate) <= precedence(target)) {
            return false;
        }
        const inspected = vscode.workspace.getConfiguration(SECTION, candidate.folder?.uri).inspect<unknown>(KEY);
        const value = candidate.configurationTarget === vscode.ConfigurationTarget.Workspace ? inspected?.workspaceValue : inspected?.workspaceFolderValue;
        return value !== undefined;
    });
}

/**
 * Builds the page of the table editor. The page holds no values of the setting: the script fills the form from messages,
 * through the DOM, so that no value can add markup to the page. The Content Security Policy lets the page load only the script
 * and style sheet of the extension.
 * @param webview The webview that shows the page.
 * @param extensionUri The folder of the extension.
 * @returns The HTML of the page.
 */
function getHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
    const nonce = createNonce();
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'tableEditor.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'tableEditor.css'));

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="${styleUri.toString()}">
    <title>${TABLE_EDITOR_TITLE}</title>
</head>
<body>
    <main>
        <h1>Table settings</h1>
        <p class="description">Blocks whose values are written in rows with a fixed number of columns, such as <code>ThrottleRPMTab</code>.
            When several entries match a block, the first one is used.</p>
        <div class="target">
            <label for="target">Save in</label>
            <select id="target"></select>
            <button id="reset" class="secondary" type="button" hidden>Reset</button>
        </div>
        <p id="status" class="status" role="status"></p>
        <p id="notice" class="notice" hidden></p>
        <div class="entries">
            <table>
                <thead>
                    <tr>
                        <th scope="col" class="number"><span class="visually-hidden">Entry</span></th>
                        <th scope="col">Path</th>
                        <th scope="col">Columns</th>
                        <th scope="col">Separator</th>
                        <th scope="col">Offset</th>
                        <th scope="col" class="fixed-width">Fixed width</th>
                        <th scope="col"><span class="visually-hidden">Actions</span></th>
                    </tr>
                </thead>
                <tbody id="entries"></tbody>
            </table>
        </div>
        <p id="empty" class="status" hidden>There are no entries, so no block is written as a table.</p>
        <button id="add" type="button">Add Entry</button>
        <h2>Fields</h2>
        <dl>
            <dt>Path</dt>
            <dd>The path of the blocks, such as <code>ThrottleRPMTab</code> or <code>CurvePoints/*</code>.
                A path is a list of block names separated by <code>/</code>, where the last name is the block and each name before it is the next block around it.
                A path that starts with <code>/</code> starts at the top of the file. <code>*</code> matches any text and <code>?</code> any one character.</dd>
            <dt>Columns</dt>
            <dd>The number of columns, such as <code>2</code>, or a path from the block to the value that holds the number, such as <code>../[2]</code>.
                A block whose number of columns is 0 or less, or cannot be found, is written normally.</dd>
            <dt>Separator</dt>
            <dd>The text between columns: a space, a tab, nothing, or other text.</dd>
            <dt>Offset</dt>
            <dd>The number of values written before the table, such as a row count.</dd>
            <dt>Fixed width</dt>
            <dd>Pad values on the left to the width of the widest value in their column, so that numbers line up on the right.</dd>
        </dl>
    </main>
    <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}

/**
 * Creates the nonce that allows the script of the page to run.
 * @returns 32 random letters and digits.
 */
function createNonce(): string {
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let nonce = '';
    for (let index = 0; index < 32; index++) {
        nonce += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    return nonce;
}
