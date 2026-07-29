/**
 * Eine Quell-Location im HTML, 0-basiert (passend zu vscode.Position).
 */
export interface SourceRange {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

/**
 * Locations eines Elements: der gesamte Element-Bereich (Start-Tag bis
 * Ende) fuer den Sprung, und optional die Inner-Range (Inhalt zwischen Start-
 * und End-Tag) fuer das Zurueckschreiben von Text-Edits. inner ist null bei
 * void- oder implizit geschlossenen Elementen.
 */
export interface ElementLoc {
  element: SourceRange;
  inner: SourceRange | null;
}

/** Mapping id -> ElementLoc, in stabiler Instrumentierungsreihenfolge. */
export class SourceMap {
  private readonly byId = new Map<number, ElementLoc>();

  set(id: number, loc: ElementLoc): void {
    this.byId.set(id, loc);
  }

  get(id: number): ElementLoc | undefined {
    return this.byId.get(id);
  }

  get size(): number {
    return this.byId.size;
  }

  entries(): Array<[number, ElementLoc]> {
    return [...this.byId.entries()];
  }
}
