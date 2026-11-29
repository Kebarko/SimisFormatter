import * as vscode from 'vscode';
import { SimisFormattingProvider } from './formattingProvider';
import { registerTableEditor } from './tableEditor';

/**
 * Registers the formatter for the language `simis`, and the command that opens the table editor.
 * VS Code activates the extension when it opens a document in that language, or when the command runs.
 * @param context The context of the extension, which disposes the registrations when the extension is deactivated.
 */
export function activate(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.languages.registerDocumentFormattingEditProvider({ language: 'simis' }, new SimisFormattingProvider()),
        registerTableEditor(context.extensionUri),
    );
}
