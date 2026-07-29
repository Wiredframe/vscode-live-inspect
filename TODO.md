# TODO

Deferred to a later session.

## Extension icon

- Add a 128x128 PNG icon (e.g. `media/icon.png`).
- Reference it via the `icon` field in `package.json`.
- Shown in the Extensions view and on the Marketplace listing.

## CI workflow

- Add `.github/workflows/ci.yml` running on push and pull request.
- Steps: `npm ci`, `npm run typecheck`, `npm run build`.
- Optionally package the VSIX as a build artifact.

## Nice to have (not scheduled)

- Faithful instrumentation without parse5 reserialization: splice `data-vscode-id` at parsed byte offsets instead of re-serializing the document.
- Keep the id mapping in sync when the editor buffer is dirty (currently the preview reflects disk state).
