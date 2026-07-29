import { serialize } from "parse5";
import { P5Node, childrenOf, isElement, parseHtml } from "../parser/htmlParser";
import { SourceMap } from "../mapping/sourceMap";

export const ID_ATTR = "data-vscode-id";

export interface InstrumentResult {
  /** Serialisiertes HTML inklusive data-vscode-id. */
  html: string;
  /** id -> SourceRange (0-basiert). */
  sourceMap: SourceMap;
}

type ElementNode = P5Node & { tagName: string; attrs: NonNullable<P5Node["attrs"]> };

/**
 * Parst das HTML, haengt jedem Element mit bekannter Source-Location ein
 * eindeutiges data-vscode-id an und baut das Mapping id -> SourceRange auf.
 * IDs werden in stabiler Dokumentreihenfolge vergeben (deterministisch).
 *
 * Asset-URLs werden bewusst NICHT umgeschrieben: die Seite wird ueber den
 * lokalen HTTP-Server ausgeliefert, relative und root-absolute Pfade loesen
 * dort nativ auf.
 */
export function instrumentHtml(rawHtml: string): InstrumentResult {
  const document = parseHtml(rawHtml);
  const sourceMap = new SourceMap();
  let nextId = 0;

  walk(document, (node) => {
    const loc = node.sourceCodeLocation;
    if (!loc) {
      // Vom Parser eingefuegte Knoten ohne Entsprechung im Quelltext ueberspringen.
      return;
    }

    const id = nextId++;
    // Vorhandenes data-vscode-id ueberschreiben statt ein zweites anzuhaengen.
    const existing = node.attrs.find((a) => a.name === ID_ATTR);
    if (existing) {
      existing.value = String(id);
    } else {
      node.attrs.push({ name: ID_ATTR, value: String(id) });
    }

    // parse5 ist 1-basiert, vscode.Position ist 0-basiert.
    const element = {
      startLine: loc.startLine - 1,
      startCol: loc.startCol - 1,
      endLine: loc.endLine - 1,
      endCol: loc.endCol - 1
    };

    // Inner-Range: zwischen Ende des Start-Tags und Anfang des End-Tags.
    // Nur vorhanden, wenn beide Tags eine Location haben.
    let inner = null;
    if (loc.startTag && loc.endTag) {
      inner = {
        startLine: loc.startTag.endLine - 1,
        startCol: loc.startTag.endCol - 1,
        endLine: loc.endTag.startLine - 1,
        endCol: loc.endTag.startCol - 1
      };
    }

    sourceMap.set(id, { element, inner });
  });

  const html = serialize(document as never);
  return { html, sourceMap };
}

/** Tiefendurchlauf, ruft `visit` fuer jedes Element auf. */
function walk(node: P5Node, visit: (el: ElementNode) => void): void {
  if (isElement(node)) {
    visit(node);
  }
  for (const child of childrenOf(node)) {
    walk(child, visit);
  }
}
