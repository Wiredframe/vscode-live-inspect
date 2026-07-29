# Changelog

## 0.2.4

- Serialize in place edits through a queue so overlapping edit messages cannot corrupt the source.
- Verify the postMessage sender in the shell and the client (only accept messages from the expected window).
- Handle errors on the async command and message paths, and surface a message instead of failing silently.
- Keep a persistent server error handler and make server start reentrancy safe.
- Clear pending timers on dispose and deactivate.
- Overwrite an existing `data-vscode-id` instead of appending a second one.
- Defensive URL decoding in the server (malformed paths return 400).
- Cap the reload debounce so continuous file changes still reload.

## 0.2.0 to 0.2.3

- Three modes in the preview toolbar: Preview, Inspect, Edit.
- Inspect outline on hover with a tag label.
- Lightweight in place text editing with write back to source, and undo/redo in the field.
- In Edit mode, focusing an element scrolls the editor to its source without stealing focus.
- Scroll position and mode are kept across reloads.
- Auto reload on changes to the HTML or any linked file, plus a reload button.

## 0.1.0

- Switched the render layer to a local HTTP server plus iframe for a faithful, browser accurate preview.

## 0.0.1 to 0.0.7

- Initial webview based preview: parse5 instrumentation, click to source, asset handling, save reload.
