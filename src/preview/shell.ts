import { randomBytes } from "crypto";

/** Zufaelliges nonce fuer das Shell-Script. */
export function getNonce(): string {
  return randomBytes(16).toString("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, 24);
}

/**
 * Webview-Shell: schlanke Modusleiste oben plus ein randloses iframe auf den
 * lokalen Server. Die Leiste liegt AUSSERHALB des iframes, veraendert den
 * Seiten-Render also nicht. Die Shell:
 *  - schaltet den Modus (preview/inspect/edit) im iframe um,
 *  - reicht select/edit vom iframe an die Extension weiter,
 *  - laedt das iframe bei 'reload' neu und stellt Modus + Scroll wieder her.
 */
export function getShellHtml(iframeSrc: string, frameOrigin: string, nonce: string): string {
  const csp = [
    `default-src 'none'`,
    `frame-src ${frameOrigin}`,
    `style-src 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`
  ].join("; ");

  return `<!DOCTYPE html>
<html>
<head>
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
  html, body { margin: 0; padding: 0; height: 100%; background: var(--vscode-editor-background, #fff); }
  body { display: flex; flex-direction: column; }
  #bar {
    display: flex; align-items: center; gap: 4px;
    padding: 4px 8px; flex: 0 0 auto;
    background: var(--vscode-sideBar-background, #f3f3f3);
    border-bottom: 1px solid var(--vscode-panel-border, rgba(0,0,0,0.1));
    font-family: var(--vscode-font-family, sans-serif);
    font-size: 12px;
  }
  #bar .seg { display: inline-flex; border: 1px solid var(--vscode-button-border, rgba(0,0,0,0.2)); border-radius: 5px; overflow: hidden; }
  #bar button {
    border: 0; background: transparent; color: var(--vscode-foreground, #333);
    padding: 3px 10px; cursor: pointer; font: inherit;
  }
  #bar .seg button + button { border-left: 1px solid var(--vscode-button-border, rgba(0,0,0,0.2)); }
  #bar button.active { background: var(--vscode-button-background, #0b5fff); color: var(--vscode-button-foreground, #fff); }
  #bar .spacer { flex: 1 1 auto; }
  #bar .icon { border: 0; padding: 3px 8px; border-radius: 5px; }
  #bar .icon:hover { background: var(--vscode-toolbar-hoverBackground, rgba(0,0,0,0.08)); }
  #hint { color: var(--vscode-descriptionForeground, #777); margin-left: 6px; }
  iframe { flex: 1 1 auto; display: block; border: 0; width: 100%; background: #fff; }
</style>
</head>
<body>
<div id="bar">
  <span class="seg">
    <button data-mode="preview" class="active">Preview</button>
    <button data-mode="inspect">Inspect</button>
    <button data-mode="edit">Edit</button>
  </span>
  <span id="hint">Preview: normale Interaktion</span>
  <span class="spacer"></span>
  <button class="icon" id="reload" title="Neu laden">&#8635;</button>
</div>
<iframe id="preview" src="${iframeSrc}" title="Live Inspect Preview"></iframe>
<script nonce="${nonce}">
(function () {
  var vscode = acquireVsCodeApi();
  var frame = document.getElementById('preview');
  var origin = ${JSON.stringify(frameOrigin)};
  var base = ${JSON.stringify(iframeSrc)};
  var currentMode = 'preview';
  var lastScroll = { x: 0, y: 0 };
  var pendingReload = false;
  var reloadCount = 0;

  var HINTS = {
    preview: 'Preview: normale Interaktion',
    inspect: 'Inspect: Klick springt zum Quelltext',
    edit: 'Edit: Text direkt bearbeiten'
  };

  function toIframe(msg) {
    if (frame.contentWindow) {
      try { frame.contentWindow.postMessage(msg, origin); } catch (e) {}
    }
  }

  var buttons = document.querySelectorAll('#bar button[data-mode]');
  function setActive(mode) {
    Array.prototype.forEach.call(buttons, function (b) {
      b.className = b.getAttribute('data-mode') === mode ? 'active' : '';
    });
    document.getElementById('hint').textContent = HINTS[mode] || '';
  }
  Array.prototype.forEach.call(buttons, function (b) {
    b.addEventListener('click', function () {
      currentMode = b.getAttribute('data-mode');
      setActive(currentMode);
      toIframe({ type: 'setMode', mode: currentMode });
    });
  });

  document.getElementById('reload').addEventListener('click', function () {
    doReload();
  });

  function doReload() {
    pendingReload = true;
    reloadCount++;
    frame.src = base + (base.indexOf('?') >= 0 ? '&' : '?') + '__reload=' + reloadCount;
  }

  // Nach jedem iframe-Load: Modus wieder setzen, Scroll ggf. wiederherstellen.
  frame.addEventListener('load', function () {
    toIframe({ type: 'setMode', mode: currentMode });
    if (pendingReload) {
      toIframe({ type: 'restoreScroll', x: lastScroll.x, y: lastScroll.y });
      pendingReload = false;
    }
  });

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d) { return; }
    if (d.type === 'reload') {
      // 'reload' kommt von der Extension (webview.postMessage).
      doReload();
      return;
    }
    // select/edit/scroll duerfen nur aus dem iframe stammen.
    if (e.source !== frame.contentWindow) { return; }
    if (d.type === 'select' || d.type === 'edit') {
      vscode.postMessage(d);
    } else if (d.type === 'scroll') {
      lastScroll = { x: d.x || 0, y: d.y || 0 };
    }
  });
}());
</script>
</body>
</html>`;
}
