/** Nachricht: Element angeklickt (inspect) oder fokussiert (edit). */
export interface SelectMessage {
  type: "select";
  id: number;
  /** true = Editor scrollt zur Quelle, ohne den Fokus zu uebernehmen (Edit-Modus). */
  keepFocus?: boolean;
}

/** Nachricht: Text eines Elements im Edit-Modus geaendert. */
export interface EditMessage {
  type: "edit";
  id: number;
  text: string;
}

export type WebviewToHost = SelectMessage | EditMessage;

export function isSelectMessage(msg: unknown): msg is SelectMessage {
  return (
    typeof msg === "object" &&
    msg !== null &&
    (msg as { type?: unknown }).type === "select" &&
    typeof (msg as { id?: unknown }).id === "number"
  );
}

export function isEditMessage(msg: unknown): msg is EditMessage {
  return (
    typeof msg === "object" &&
    msg !== null &&
    (msg as { type?: unknown }).type === "edit" &&
    typeof (msg as { id?: unknown }).id === "number" &&
    typeof (msg as { text?: unknown }).text === "string"
  );
}
