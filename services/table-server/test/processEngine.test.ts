import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { processEngine, type EngineListener } from "../src/engine.js";

const bridge = fileURLToPath(new URL("./fixtures/fake-bridge.mjs", import.meta.url));

describe("process engine", () => {
  it("runs a bridge as a child process and routes its messages", async () => {
    const seen: string[] = [];
    let resolveOver: () => void;
    const over = new Promise<void>((r) => (resolveOver = r));
    let engine: ReturnType<ReturnType<typeof processEngine>["create"]>;

    const listener: EngineListener = {
      snapshot: (playerId, s) => seen.push(`snapshot ${playerId} you=${s.you}`),
      decision: (playerId, d) => {
        seen.push(`decision ${playerId} ${d.id}`);
        engine.answer(playerId, d.id, { bool: true });
      },
      decisionCleared: (playerId, id) => seen.push(`cleared ${playerId} ${id}`),
      events: (events) => seen.push(`events ${events.map((e) => e.text).join("|")}`),
      gameOver: (r) => {
        seen.push(`over ${r.winnerId} ${r.reason}`);
        resolveOver();
      },
      deckProblems: () => {},
      error: (message) => seen.push(`error ${message}`),
    };

    engine = processEngine(`"${process.execPath}" "${bridge}"`).create(listener);
    const deck = { name: "D", format: "modern" as const, commanders: [], cards: [] };
    engine.start({ gameId: "g", format: "modern", players: [{ id: "p1", name: "Spellblade", deck }, { id: "p2", name: "Sam", deck }] });
    await over;
    engine.stop();

    expect(seen).toEqual([
      "snapshot p1 you=p1",
      "snapshot p2 you=p2",
      "events Spellblade's turn.",
      "decision p1 d1",
      "cleared p1 d1",
      "over p1 the test ending",
    ]);
  });
});
