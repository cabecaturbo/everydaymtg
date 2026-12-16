import type { AddressInfo } from "node:net";
import type { ClientMessage, ServerMessage } from "@everyday/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { missingEngine } from "../src/engine.js";
import { createTableServer, type TableServer } from "../src/server.js";

let server: TableServer | null = null;

afterEach(async () => {
  await server?.close();
  server = null;
});

async function start(allowedOrigins: string[] = []) {
  server = createTableServer({ engines: missingEngine, allowedOrigins });
  await new Promise<void>((resolve) => server!.http.listen(0, "127.0.0.1", resolve));
  return (server.http.address() as AddressInfo).port;
}

function client(port: number, code: string, origin?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/tables/${code}`, origin ? { origin } : {});
  const messages: ServerMessage[] = [];
  ws.on("message", (data) => messages.push(JSON.parse(String(data)) as ServerMessage));
  const opened = new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
    ws.once("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
  return {
    ws,
    messages,
    opened,
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    waitFor: (test: (m: ServerMessage) => boolean, ms = 2000) =>
      new Promise<ServerMessage>((resolve, reject) => {
        const found = messages.find(test);
        if (found) return resolve(found);
        const timer = setTimeout(() => reject(new Error("timed out")), ms);
        ws.on("message", (data) => {
          const m = JSON.parse(String(data)) as ServerMessage;
          if (test(m)) {
            clearTimeout(timer);
            resolve(m);
          }
        });
      }),
  };
}

describe("table server over WebSocket", () => {
  it("lets two browsers sit at the same table and chat", async () => {
    const port = await start();
    const a = client(port, "amber-goblin-tide");
    await a.opened;
    a.send({ type: "join", tableCode: "amber-goblin-tide", playerName: "Spellblade", clientId: "a", format: "modern" });
    const b = client(port, "amber-goblin-tide");
    await b.opened;
    b.send({ type: "join", tableCode: "amber-goblin-tide", playerName: "Sam", clientId: "b" });

    const lobby = await a.waitFor((m) => m.type === "lobby" && m.lobby.seats.length === 2);
    expect(lobby).toMatchObject({ lobby: { format: "modern", maxSeats: 2, engine: "missing" } });

    a.send({ type: "chat", text: "shuffle up" });
    const chat = await b.waitFor((m) => m.type === "chat");
    expect(chat).toMatchObject({ message: { text: "shuffle up" } });
    a.ws.close();
    b.ws.close();
  });

  it("answers the health check", async () => {
    const port = await start();
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(await res.json()).toEqual({ ok: true, tables: 0, engine: "missing" });
  });

  it("refuses bad table codes and sites that aren't allowed", async () => {
    const port = await start(["https://everyday.example"]);
    await expect(client(port, "not_a_code").opened).rejects.toThrow(/404/);
    await expect(client(port, "amber-goblin-tide", "https://elsewhere.example").opened).rejects.toThrow(/403/);
    const ok = client(port, "amber-goblin-tide", "https://everyday.example");
    await ok.opened;
    ok.ws.close();
  });

  it("insists on a join before anything else", async () => {
    const port = await start();
    const a = client(port, "amber-goblin-tide");
    await a.opened;
    a.send({ type: "chat", text: "hi" });
    const error = await a.waitFor((m) => m.type === "error");
    expect(error).toMatchObject({ message: "Join the table first." });
  });
});
