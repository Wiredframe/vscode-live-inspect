import * as vscode from "vscode";
import * as nodePath from "path";
import { instrumentHtml } from "./instrumentation/instrumentHtml";
import { ElementLoc } from "./mapping/sourceMap";
import { PreviewServer } from "./server/previewServer";
import { getNonce, getShellHtml } from "./preview/shell";
import { isEditMessage, isSelectMessage } from "./messaging/messages";

let panel: vscode.WebviewPanel | undefined;
let server: PreviewServer | undefined;
let watcher: vscode.FileSystemWatcher | undefined;
let highlightDecoration: vscode.TextEditorDecorationType | undefined;
let highlightTimer: ReturnType<typeof setTimeout> | undefined;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
let reloadDeadline = 0;

/** Edits werden serialisiert, damit ueberlappende Nachrichten keine veralteten
 * Ranges nutzen und die Quelle nicht beschaedigen. */
let editQueue: Promise<void> = Promise.resolve();

interface PreviewState {
  documentUri: vscode.Uri;
}
let current: PreviewState | undefined;

export function activate(context: vscode.ExtensionContext): void {
  server = new PreviewServer();

  highlightDecoration = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
    borderRadius: "2px"
  });
  context.subscriptions.push(highlightDecoration);

  context.subscriptions.push(
    vscode.commands.registerCommand("liveInspect.openPreview", () => openPreview()),
    vscode.commands.registerCommand("liveInspect.reload", () => reloadPreview())
  );

  // Speichern im Editor -> neu laden (HTML selbst oder Asset im Root-Baum).
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (isUnderRoot(doc.uri.fsPath)) {
        reloadPreview();
      }
    })
  );
}

async function openPreview(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "html") {
    vscode.window.showWarningMessage(
      "Live Inspect: Bitte zuerst eine HTML-Datei oeffnen und fokussieren."
    );
    return;
  }

  const document = editor.document;
  if (document.uri.scheme !== "file") {
    vscode.window.showWarningMessage(
      "Live Inspect: Die Datei muss gespeichert sein (file-Schema)."
    );
    return;
  }
  if (!server) {
    return;
  }

  try {
    const rootFsPath = rootForDocument(document);
    const port = await server.start(rootFsPath);
    ensureWatcher(rootFsPath);

    const relSegments = nodePath.relative(rootFsPath, document.uri.fsPath).split(nodePath.sep);
    const relUrl = relSegments.map(encodeURIComponent).join("/");

    const serverUri = vscode.Uri.parse(`http://127.0.0.1:${port}`);
    const externalUri = await vscode.env.asExternalUri(serverUri);
    const frameOrigin = `${externalUri.scheme}://${externalUri.authority}`;
    const base = externalUri.toString().replace(/\/+$/, "");
    const iframeSrc = `${base}/${relUrl}`;

    ensurePanel();
    if (!panel) {
      return;
    }

    current = { documentUri: document.uri };
    panel.title = `Live Inspect: ${nameOf(document.uri)}`;
    panel.webview.html = getShellHtml(iframeSrc, frameOrigin, getNonce());
    panel.reveal(vscode.ViewColumn.Beside, true);
  } catch (err) {
    vscode.window.showErrorMessage(`Live Inspect: Vorschau konnte nicht gestartet werden: ${err}`);
  }
}

function ensurePanel(): void {
  if (panel) {
    return;
  }
  panel = vscode.window.createWebviewPanel(
    "liveInspect.preview",
    "Live Inspect",
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true }
  );
  panel.onDidDispose(() => {
    panel = undefined;
    current = undefined;
    clearTimers();
    void server?.stop();
    watcher?.dispose();
    watcher = undefined;
  });
  panel.webview.onDidReceiveMessage((msg) => {
    if (isSelectMessage(msg)) {
      void revealSource(msg.id, msg.keepFocus === true);
    } else if (isEditMessage(msg)) {
      // Serialisiert ausfuehren: jeder Edit loest seine Range gegen den durch
      // den vorherigen Edit bereits aktualisierten Puffer auf.
      const { id, text } = msg;
      editQueue = editQueue.then(() => applyEdit(id, text)).catch((err) => {
        console.error("Live Inspect applyEdit:", err);
      });
    }
  });
}

/** FileSystemWatcher auf den Server-Root: auch externe Aenderungen laden neu. */
function ensureWatcher(rootFsPath: string): void {
  if (watcher) {
    watcher.dispose();
  }
  const pattern = new vscode.RelativePattern(vscode.Uri.file(rootFsPath), "**/*");
  watcher = vscode.workspace.createFileSystemWatcher(pattern);
  const onChange = () => reloadPreview();
  watcher.onDidChange(onChange);
  watcher.onDidCreate(onChange);
  watcher.onDidDelete(onChange);
}

/**
 * Reload entprellt (120 ms), mit Obergrenze (600 ms), damit kontinuierliche
 * Aenderungen (z. B. ein CSS-Build) den Reload nicht endlos hinauszoegern.
 */
function reloadPreview(): void {
  if (!panel) {
    return;
  }
  const now = Date.now();
  if (!reloadTimer) {
    reloadDeadline = now + 600;
  }
  if (reloadTimer) {
    clearTimeout(reloadTimer);
  }
  const delay = Math.max(0, Math.min(120, reloadDeadline - now));
  reloadTimer = setTimeout(() => {
    reloadTimer = undefined;
    panel?.webview.postMessage({ type: "reload" });
  }, delay);
}

/**
 * Instrumentiert den Live-Editor-Puffer und liefert Dokument und Location zur
 * id. So werden Klick- und Edit-Positionen gegen den aktuellen Editor-Stand
 * aufgeloest (auch bei ungespeicherten Text-Aenderungen).
 */
async function locate(
  id: number
): Promise<{ doc: vscode.TextDocument; loc: ElementLoc } | undefined> {
  if (!current) {
    return undefined;
  }
  const doc = await vscode.workspace.openTextDocument(current.documentUri);
  const { sourceMap } = instrumentHtml(doc.getText());
  const loc = sourceMap.get(id);
  return loc ? { doc, loc } : undefined;
}

/**
 * Springt im HTML-Editor zur Quell-Location des Elements. Mit keepFocus scrollt
 * der Editor nur mit, ohne den Fokus zu uebernehmen (Edit-Modus: Cursor bleibt
 * im Preview-Feld).
 */
async function revealSource(id: number, keepFocus = false): Promise<void> {
  try {
    const found = await locate(id);
    if (!found) {
      return;
    }
    const r = found.loc.element;
    const editor = await vscode.window.showTextDocument(found.doc, {
      viewColumn: vscode.ViewColumn.One,
      preserveFocus: keepFocus
    });

    const start = new vscode.Position(r.startLine, r.startCol);
    const end = new vscode.Position(r.endLine, r.endCol);
    const elementRange = new vscode.Range(start, end);
    editor.selection = new vscode.Selection(start, start);
    editor.revealRange(elementRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    flashHighlight(editor, elementRange);
  } catch (err) {
    console.error("Live Inspect revealSource:", err);
  }
}

/** Schreibt geaenderten Text eines Blattelements in die Quelle zurueck. */
async function applyEdit(id: number, text: string): Promise<void> {
  const found = await locate(id);
  if (!found || !found.loc.inner) {
    return; // nur Elemente mit Inner-Range (Text-Blatt) sind editierbar
  }
  const inner = found.loc.inner;
  const range = new vscode.Range(
    new vscode.Position(inner.startLine, inner.startCol),
    new vscode.Position(inner.endLine, inner.endCol)
  );
  const edit = new vscode.WorkspaceEdit();
  edit.replace(found.doc.uri, range, escapeHtmlText(text));
  await vscode.workspace.applyEdit(edit);
}

/** Escaped Text-Inhalt fuers HTML (nur &, <, >). */
function escapeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function clearTimers(): void {
  if (reloadTimer) {
    clearTimeout(reloadTimer);
    reloadTimer = undefined;
  }
  if (highlightTimer) {
    clearTimeout(highlightTimer);
    highlightTimer = undefined;
  }
}

function flashHighlight(editor: vscode.TextEditor, range: vscode.Range): void {
  if (!highlightDecoration) {
    return;
  }
  if (highlightTimer) {
    clearTimeout(highlightTimer);
    highlightTimer = undefined;
  }
  editor.setDecorations(highlightDecoration, [range]);
  highlightTimer = setTimeout(() => {
    editor.setDecorations(highlightDecoration!, []);
    highlightTimer = undefined;
  }, 1200);
}

function isUnderRoot(fsPath: string): boolean {
  if (!panel || !server?.running) {
    return false;
  }
  const root = server.root;
  return fsPath === root || fsPath.startsWith(root + nodePath.sep);
}

function rootForDocument(document: vscode.TextDocument): string {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (folder) {
    return folder.uri.fsPath;
  }
  return nodePath.dirname(document.uri.fsPath);
}

function nameOf(uri: vscode.Uri): string {
  const parts = uri.path.split("/");
  return parts[parts.length - 1] || uri.path;
}

export function deactivate(): void {
  clearTimers();
  panel?.dispose();
  panel = undefined;
  current = undefined;
  watcher?.dispose();
  watcher = undefined;
  void server?.stop();
  server = undefined;
}
