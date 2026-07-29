import * as http from "http";
import { readFile, stat } from "fs/promises";
import * as nodePath from "path";
import { instrumentHtml } from "../instrumentation/instrumentHtml";
import { getClientScript } from "../preview/client";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm"
};

/**
 * Kleiner lokaler HTTP-Server. Liefert den Root-Ordner unveraendert aus, nur
 * HTML wird beim Ausliefern instrumentiert (data-vscode-id + Klick-Script).
 * Dadurch rendert die Seite im iframe wie in einem echten Browser.
 */
export class PreviewServer {
  private server: http.Server | undefined;
  private rootFsPath = "";
  private port = 0;
  private pending: Promise<number> | undefined;

  get running(): boolean {
    return !!this.server;
  }

  get root(): string {
    return this.rootFsPath;
  }

  /**
   * Startet den Server fuer rootFsPath (oder liefert den laufenden Port).
   * Reentrancy-geschuetzt: gleichzeitige Aufrufe werden serialisiert, damit
   * kein stop() einen gerade gestarteten Server schliesst.
   */
  async start(rootFsPath: string): Promise<number> {
    if (this.server && this.rootFsPath === rootFsPath) {
      return this.port;
    }
    if (this.pending) {
      await this.pending.catch(() => undefined);
      return this.start(rootFsPath);
    }
    this.pending = this.doStart(rootFsPath);
    try {
      return await this.pending;
    } finally {
      this.pending = undefined;
    }
  }

  private async doStart(rootFsPath: string): Promise<number> {
    if (this.server && this.rootFsPath === rootFsPath) {
      return this.port;
    }
    await this.stop();
    this.rootFsPath = rootFsPath;

    const server = http.createServer((req, res) => {
      void this.handle(req, res);
    });
    // Persistenter Error-Handler: ein spaeterer Socket-Fehler soll den
    // Extension-Host nicht als uncaught exception abstuerzen lassen.
    server.on("error", () => undefined);
    this.server = server;

    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => reject(err);
      server.once("error", onError);
      server.listen(0, "127.0.0.1", () => {
        server.removeListener("error", onError);
        resolve();
      });
    });

    const addr = server.address();
    this.port = addr && typeof addr === "object" ? addr.port : 0;
    return this.port;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    this.port = 0;
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let urlPath: string;
    try {
      urlPath = decodeURIComponent((req.url ?? "/").split(/[?#]/)[0]);
    } catch {
      res.writeHead(400);
      res.end("Bad request");
      return;
    }
    try {
      const rel = urlPath.replace(/^\/+/, "");
      let abs = nodePath.resolve(this.rootFsPath, rel);

      // Traversal-Schutz: nur innerhalb des Root ausliefern.
      if (abs !== this.rootFsPath && !abs.startsWith(this.rootFsPath + nodePath.sep)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      let info = await stat(abs).catch(() => undefined);
      if (info && info.isDirectory()) {
        abs = nodePath.join(abs, "index.html");
        info = await stat(abs).catch(() => undefined);
      }
      if (!info || !info.isFile()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const ext = nodePath.extname(abs).toLowerCase();
      if (ext === ".html" || ext === ".htm") {
        const raw = await readFile(abs, "utf8");
        const { html } = instrumentHtml(raw);
        const out = injectBeforeHeadEnd(html, getClientScript());
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        });
        res.end(out);
        return;
      }

      const buf = await readFile(abs);
      res.writeHead(200, {
        "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "no-store"
      });
      res.end(buf);
    } catch {
      res.writeHead(500);
      res.end("Server error");
    }
  }
}

/**
 * Fuegt ein Snippet vor </head> ein (oder vor </body>, sonst ans Ende).
 * Funktions-Ersetzung, damit `$`-Sequenzen im Snippet nicht als
 * Replacement-Pattern interpretiert werden.
 */
function injectBeforeHeadEnd(html: string, snippet: string): string {
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, () => `${snippet}\n</head>`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `${snippet}\n</body>`);
  }
  return `${html}\n${snippet}`;
}
