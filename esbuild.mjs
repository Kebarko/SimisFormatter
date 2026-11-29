// Bundles the extension into dist/extension.js, and the script and style sheet of the table editor,
// which run in a webview, into dist/tableEditor.js and dist/tableEditor.css.
// Usage: node esbuild.mjs [--production] [--watch]
import * as esbuild from 'esbuild';

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const contexts = await Promise.all([
    esbuild.context({
        entryPoints: ['src/extension.ts'],
        bundle: true,
        format: 'cjs',
        platform: 'node',
        // VS Code 1.90, the oldest version the extension supports, runs extensions on Node 20.
        target: 'node20',
        outfile: 'dist/extension.js',
        external: ['vscode'],
        sourcemap: !production,
        sourcesContent: false,
        minify: production,
        logLevel: 'info',
    }),
    esbuild.context({
        entryPoints: ['src/webview/tableEditor.ts', 'src/webview/tableEditor.css'],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        // VS Code 1.90 shows webviews in Chromium 122.
        target: 'chrome122',
        outdir: 'dist',
        sourcemap: !production,
        sourcesContent: false,
        minify: production,
        logLevel: 'info',
    }),
]);

if (watch) {
    await Promise.all(contexts.map((context) => context.watch()));
} else {
    await Promise.all(contexts.map((context) => context.rebuild()));
    await Promise.all(contexts.map((context) => context.dispose()));
}
