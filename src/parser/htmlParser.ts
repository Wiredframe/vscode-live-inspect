import { parse } from "parse5";

/**
 * Minimale, strukturelle Sicht auf die parse5-Knoten. Wir definieren die Typen
 * lokal, um nicht an tiefe parse5-Interna gebunden zu sein. skipLibCheck deckt
 * die Cast-Grenze ab.
 */
export interface P5Location {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
  startOffset: number;
  endOffset: number;
  /** Location des Start-Tags (fuer die Inner-Range). */
  startTag?: P5Location;
  /** Location des End-Tags (fehlt bei void/implizit geschlossenen Elementen). */
  endTag?: P5Location;
}

export interface P5Attr {
  name: string;
  value: string;
}

export interface P5Node {
  nodeName: string;
  tagName?: string;
  attrs?: P5Attr[];
  childNodes?: P5Node[];
  /** <template>-Inhalt liegt in einem eigenen DocumentFragment. */
  content?: { childNodes: P5Node[] };
  sourceCodeLocation?: P5Location | null;
}

/** Ist der Knoten ein Element (hat also einen Tag-Namen und Attribute)? */
export function isElement(node: P5Node): node is P5Node & { tagName: string; attrs: P5Attr[] } {
  return typeof node.tagName === "string";
}

/** Alle Kindknoten inklusive template-Inhalt. */
export function childrenOf(node: P5Node): P5Node[] {
  const kids = node.childNodes ?? [];
  if (node.content?.childNodes) {
    return [...kids, ...node.content.childNodes];
  }
  return kids;
}

/**
 * Parst HTML mit Source-Locations. Jeder Element-Knoten traegt danach
 * `sourceCodeLocation` mit 1-basierten Zeilen und Spalten.
 */
export function parseHtml(html: string): P5Node {
  return parse(html, { sourceCodeLocationInfo: true }) as unknown as P5Node;
}
