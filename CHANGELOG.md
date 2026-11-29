# Changelog

## 0.2.0 (2026-11-29)

- Adds a form for the `simisFormatter.table` setting, which the Settings editor can edit only in settings.json. Run **SimisFormatter: Edit Table Settings**, or click the link in the description of the setting.
- The indentation is set with the new settings `simisFormatter.indentSize` and `simisFormatter.indentCharacter`, which work as in SimisSharp and indent with one tab by default. It no longer follows the indentation of the editor (`editor.insertSpaces` and `editor.tabSize`), so a file whose indentation VS Code detected as spaces is now indented with tabs, unless the settings say otherwise.

## 0.1.1 (2026-11-26)

- Starts when a SIMIS file is opened. Version 0.1.0 never started, so VS Code reported that there was no formatter for SIMIS files.
- Works in folders that are not trusted (Restricted Mode). Before, VS Code turned the extension off in such a folder, so its SIMIS files opened as plain text and could not be formatted.

## 0.1.0 (2026-11-22)

- Formats the text SIMIS files of MSTS and Open Rails, such as engines, wagons, consists and activities, with the rules of SimisSharp 0.1.0.
- Recognizes these files by their extension, their name or their first line.
- Keeps comment blocks, blank lines and quotes, writes tables such as `ThrottleRPMTab` in aligned columns, and can be configured in the `simisFormatter` settings.
