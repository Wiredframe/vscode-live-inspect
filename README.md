# Live Inspect

A faithful HTML live preview for VS Code with click to source, an inspect outline, and lightweight in place text editing. Inspired by the Live Preview of Adobe Brackets.

Live Inspect renders your page through a small local HTTP server inside an iframe, so it looks exactly like a real browser. On top of that render it adds a mapping from every DOM element back to its position in the source, without source maps and without a framework.

## Features

- **Faithful rendering.** The page is served by a local HTTP server and shown in an iframe, so CSS, fonts and the page's own JavaScript run natively. No injected styles, no reserialized asset URLs.
- **Click to source.** In Inspect mode a click on any element jumps the editor to the exact spot in the HTML and highlights it. The innermost element wins.
- **Inspect outline.** Hovering shows a DevTools style outline plus a tag label of the element a click would select.
- **Lightweight editing.** In Edit mode text leaf elements become editable. What you type is written back into the HTML source. Cmd/Ctrl+Z undoes inside the field. Focusing an element also scrolls the editor to its source without stealing focus.
- **Three modes.** A slim toolbar switches between Preview (normal browsing), Inspect (outline plus click to source) and Edit.
- **Auto reload with scroll kept.** Saving the HTML or any linked file (CSS, JS, images) reloads the preview and keeps the scroll position and the current mode.

## How it works

1. `parse5` parses the HTML with `sourceCodeLocationInfo`, so every element carries its source location.
2. Each element gets a unique `data-vscode-id`, mapped to its source range. This is the Brackets approach: the preview never tries to map a rendered DOM back to source, it just sends the id back on click.
3. A local HTTP server serves the folder as is. Only HTML is instrumented on the fly (ids plus a tiny client script). Everything else is served raw, so relative and root absolute paths resolve natively.
4. The webview hosts only an iframe pointing at the server plus a thin toolbar. Clicks and edits travel from the iframe via `postMessage` to the extension.

The architecture is split cleanly: parser, instrumentation, mapping, server, preview shell, messaging.

## Install

Prebuilt VSIX:

```bash
code --install-extension live-inspect-<version>.vsix
```

Or build it yourself (see below) and install the produced `.vsix`.

## Usage

1. Open an HTML file (it must be a saved file on disk).
2. Run **Open Live Inspect Preview** from the editor title bar, the context menu or the Command Palette.
3. Switch modes in the toolbar. Inspect to jump to source, Edit to change text in place.

## Development

```bash
npm install
npm run build      # bundle once with esbuild
npm run watch      # rebuild on change
npm run typecheck  # tsc --noEmit
```

Press `F5` in VS Code to launch the Extension Development Host.

Package a VSIX:

```bash
npx @vscode/vsce package
```

## Limitations

- Editing writes back the plain text content of text only leaf elements. Elements that contain child tags are not editable, and source whitespace formatting inside an edited element may be normalized.
- The preview reflects the state on disk. Unsaved editor changes appear after a save and reload.
- HTML is reserialized by parse5 for the preview. For valid pages this is faithful, but very unusual markup could differ slightly from the raw bytes.

## Security

The local HTTP server binds to `127.0.0.1` and serves the files under the preview root (the workspace folder, or the file's directory when there is no workspace) while a preview is open. Do not use it to preview folders whose contents you would not want reachable from your own machine on localhost.

## License

MIT. See [LICENSE](LICENSE).
