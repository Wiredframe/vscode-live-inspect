/**
 * Browserseitiges Script, das der Server in die ausgelieferte HTML injiziert.
 * Laeuft im iframe (echter Browser-Kontext), kommuniziert per
 * window.parent.postMessage mit der Shell.
 *
 * Modi:
 *  - preview: normales Browsen, keine Eingriffe.
 *  - inspect: Hover-Outline (DevTools-artig) + Klick springt zum Quelltext.
 *  - edit:    Text-Blattelemente werden contenteditable, Aenderungen gehen
 *             zurueck in die Quelle.
 *
 * Zusaetzlich meldet es die Scroll-Position an die Shell (fuer Reload ohne
 * Scroll-Verlust) und reagiert auf setMode / restoreScroll.
 */
export function getClientScript(): string {
  return `<script>
(function () {
  var mode = 'preview';
  var SKIP = { SCRIPT:1, STYLE:1, META:1, LINK:1, HEAD:1, HTML:1, TITLE:1, BASE:1, NOSCRIPT:1, TEMPLATE:1 };

  function post(msg) { try { window.parent.postMessage(msg, '*'); } catch (e) {} }

  // ---------- Inspect: Overlay-Umrandung ----------
  var overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #4c9aff;background:rgba(76,154,255,0.12);display:none;box-sizing:border-box;';
  var label = document.createElement('div');
  label.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#4c9aff;color:#fff;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;padding:1px 6px;border-radius:3px;display:none;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis;';
  function attach() {
    if (!overlay.parentNode && document.body) {
      document.body.appendChild(overlay);
      document.body.appendChild(label);
    }
  }
  function describe(el) {
    var s = el.tagName.toLowerCase();
    if (el.id) { s += '#' + el.id; }
    if (el.classList && el.classList.length) {
      s += '.' + Array.prototype.join.call(el.classList, '.');
    }
    return s;
  }
  function showOutline(el) {
    attach();
    var r = el.getBoundingClientRect();
    overlay.style.display = 'block';
    overlay.style.left = r.left + 'px';
    overlay.style.top = r.top + 'px';
    overlay.style.width = r.width + 'px';
    overlay.style.height = r.height + 'px';
    label.style.display = 'block';
    label.textContent = describe(el);
    var ly = r.top - 22;
    if (ly < 0) { ly = r.top + 2; }
    label.style.left = r.left + 'px';
    label.style.top = ly + 'px';
  }
  function hideOutline() {
    overlay.style.display = 'none';
    label.style.display = 'none';
  }

  var hovered = null;
  document.addEventListener('mouseover', function (e) {
    if (mode !== 'inspect') { return; }
    var el = e.target && e.target.closest ? e.target.closest('[data-vscode-id]') : null;
    hovered = el;
    if (el) { showOutline(el); } else { hideOutline(); }
  }, true);
  document.addEventListener('mouseout', function (e) {
    if (mode !== 'inspect') { return; }
    if (!e.relatedTarget) { hideOutline(); hovered = null; }
  }, true);

  // ---------- Klick zu Quelltext (nur inspect) ----------
  document.addEventListener('click', function (e) {
    if (mode !== 'inspect') { return; }
    var el = e.target && e.target.closest ? e.target.closest('[data-vscode-id]') : null;
    if (!el) { return; }
    var raw = el.getAttribute('data-vscode-id');
    if (raw === null) { return; }
    var id = parseInt(raw, 10);
    if (isNaN(id)) { return; }
    e.preventDefault();
    e.stopPropagation();
    post({ type: 'select', id: id });
  }, true);

  // ---------- Edit: contenteditable + Rueckschreiben ----------
  var editables = [];
  function isEditable(el) {
    if (SKIP[el.tagName]) { return false; }
    if (el.children && el.children.length > 0) { return false; }
    if (!el.textContent || !el.textContent.replace(/\\s+/g, '')) { return false; }
    if (el.getClientRects().length === 0) { return false; }
    return true;
  }
  function sendEdit(el) {
    var raw = el.getAttribute('data-vscode-id');
    if (raw === null) { return; }
    var id = parseInt(raw, 10);
    if (isNaN(id)) { return; }
    post({ type: 'edit', id: id, text: el.textContent });
  }
  function bindEdit(el) {
    var timer = null;
    function schedule() {
      if (timer) { clearTimeout(timer); }
      timer = setTimeout(function () { sendEdit(el); }, 400);
    }
    el._liInput = function () { schedule(); };
    el._liBlur = function () { if (timer) { clearTimeout(timer); } sendEdit(el); };
    el._liKey = function (e) {
      var mod = e.metaKey || e.ctrlKey;
      var k = e.key.toLowerCase();
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        el.blur();
        return;
      }
      // Undo/Redo im Feld (OS-Default), Ergebnis sofort in die Quelle syncen.
      if (mod && k === 'z') {
        e.preventDefault();
        document.execCommand(e.shiftKey ? 'redo' : 'undo');
        sendEdit(el);
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault();
        document.execCommand('redo');
        sendEdit(el);
      }
    };
    // Beim Fokussieren zur Quelle springen, ohne den Fokus zu uebernehmen.
    el._liFocus = function () {
      var raw = el.getAttribute('data-vscode-id');
      if (raw === null) { return; }
      var id = parseInt(raw, 10);
      if (isNaN(id)) { return; }
      post({ type: 'select', id: id, keepFocus: true });
    };
    el.addEventListener('input', el._liInput);
    el.addEventListener('blur', el._liBlur);
    el.addEventListener('keydown', el._liKey);
    el.addEventListener('focus', el._liFocus);
  }
  function enableEdit() {
    editables = [];
    var all = document.querySelectorAll('[data-vscode-id]');
    Array.prototype.forEach.call(all, function (el) {
      if (!isEditable(el)) { return; }
      el.setAttribute('contenteditable', 'true');
      el.style.outline = '1px dashed rgba(76,154,255,0.5)';
      bindEdit(el);
      editables.push(el);
    });
  }
  function disableEdit() {
    editables.forEach(function (el) {
      el.removeAttribute('contenteditable');
      el.style.outline = '';
      if (el._liInput) { el.removeEventListener('input', el._liInput); }
      if (el._liBlur) { el.removeEventListener('blur', el._liBlur); }
      if (el._liKey) { el.removeEventListener('keydown', el._liKey); }
      if (el._liFocus) { el.removeEventListener('focus', el._liFocus); }
    });
    editables = [];
  }

  function setMode(next) {
    if (next === mode) { return; }
    if (mode === 'edit') { disableEdit(); }
    mode = next;
    hideOutline();
    hovered = null;
    if (mode === 'edit') { enableEdit(); }
  }

  // ---------- Scroll melden / wiederherstellen ----------
  var scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (mode === 'inspect' && hovered) { showOutline(hovered); }
    if (scrollTimer) { return; }
    scrollTimer = setTimeout(function () {
      scrollTimer = null;
      post({ type: 'scroll', x: window.scrollX, y: window.scrollY });
    }, 150);
  }, true);
  window.addEventListener('resize', function () {
    if (mode === 'inspect' && hovered) { showOutline(hovered); }
  });

  window.addEventListener('message', function (e) {
    // Nur Steuernachrichten der Parent-Shell akzeptieren.
    if (e.source !== window.parent) { return; }
    var d = e.data;
    if (!d) { return; }
    if (d.type === 'setMode') {
      setMode(d.mode);
    } else if (d.type === 'restoreScroll') {
      window.scrollTo(d.x || 0, d.y || 0);
    }
  });
}());
</script>`;
}
