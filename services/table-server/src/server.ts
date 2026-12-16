import { createServer, type Server } from "node:http";
import type { ClientMessage, ServerMessage } from "@everyday/protocol";
import { WebSocket, WebSocketServer } from "ws";
import type { EngineFactory } from "./engine.js";
import { Table, validTableCode, type Connection } from "./table.js";

export interface ServerOptions {
  engines: EngineFactory;
  /** Browser origins allowed to connect. Empty means any (fine for local play). */
  allowedOrigins?: string[];
  /** Tables nobody is connected to are closed after this long. */
  idleTableMs?: number;
  lobbySeatGraceMs?: number;
}

export interface TableServer {
  http: Server;
  tables: Map<string, Table>;
  close(): Promise<void>;
}

const MAX_MESSAGE_BYTES = 256 * 1024;

export function createTableServer(options: ServerOptions): TableServer {
  const tables = new Map<string, Table>();
  const allowed = new Set((options.allowedOrigins ?? []).map((o) => o.replace(/\/$/, "")));

  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify({ ok: true, tables: tables.size, engine: options.engines.status }));
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Everyday MTG table server. Tables live at /tables/<code> over WebSocket.");
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  http.on("upgrade", (req, socket, head) => {
    const match = /^\/tables\/([a-z-]+)\/?$/.exec(new URL(req.url ?? "/", "http://x").pathname);
    const origin = req.headers.origin?.replace(/\/$/, "");
    if (!match || !validTableCode(match[1]!)) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
      return;
    }
    if (allowed.size > 0 && (!origin || !allowed.has(origin))) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, match[1]!));
  });

  function attach(ws: WebSocket, code: string) {
    const connection: Connection = {
      send(message: ServerMessage) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
      },
      close(closeCode, reason) {
        ws.close(closeCode, reason);
      },
    };
    let seatId: string | null = null;
    let table: Table | null = null;

    ws.on("message", (data) => {
      let message: ClientMessage;
      try {
        message = JSON.parse(String(data)) as ClientMessage;
      } catch {
        connection.send({ type: "error", message: "The table couldn't read that message.", recoverable: true });
        return;
      }
      if (!seatId) {
        if (message.type !== "join" || typeof message.clientId !== "string" || message.tableCode !== code) {
          connection.send({ type: "error", message: "Join the table first.", recoverable: false });
          ws.close(4002, "Join first");
          return;
        }
        table = tables.get(code) ?? new Table(code, options.engines, { lobbySeatGraceMs: options.lobbySeatGraceMs });
        tables.set(code, table);
        seatId = table.join(connection, message);
        return;
      }
      table?.handle(seatId, message);
    });

    ws.on("close", () => {
      if (table && seatId) table.disconnect(seatId, connection);
    });
  }

  // Sweep tables nobody has been connected to for a while.
  const idle = options.idleTableMs ?? 30 * 60_000;
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, table] of tables) {
      if (table.isEmpty || (table.connectedCount === 0 && now - table.lastActivity > idle)) {
        table.close();
        tables.delete(code);
      }
    }
  }, 60_000);
  sweep.unref();

  return {
    http,
    tables,
    async close() {
      clearInterval(sweep);
      for (const table of tables.values()) table.close();
      tables.clear();
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
