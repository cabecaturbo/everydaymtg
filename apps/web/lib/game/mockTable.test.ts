import type { Answer, Decision, GameEvent, GameSnapshot, ServerMessage } from "@everyday/protocol";
import { describe, expect, it } from "vitest";
import { MockTable } from "./mockTable";

/** Plays a whole demo game with a simple autopilot in the "you" seat. */
async function playOut(players: 2 | 3 | 4, seed: number) {
  const table = new MockTable({ players, pace: 0, seed });
  let snapshot: GameSnapshot | null = null;
  const events: GameEvent[] = [];
  const decisions: Decision[] = [];
  let errors = 0;

  const done = new Promise<void>((resolve) => {
    table.onMessage((m: ServerMessage) => {
      if (m.type === "snapshot") {
        snapshot = m.snapshot;
        if (m.snapshot.winnerId) resolve();
      }
      if (m.type === "events") events.push(...m.events);
      if (m.type === "error") errors++;
      if (m.type === "decision") {
        decisions.push(m.decision);
        const d = m.decision;
        let answer: Answer = { pass: true };
        if (d.kind === "mulligan") answer = { optionIds: ["keep"] };
        else if (d.kind === "priority") answer = d.playable?.length && Math.random() < 0.9 ? { optionIds: [d.playable[0]!] } : { pass: true };
        else if (d.kind === "chooseTargets") answer = { optionIds: [d.options.find((o) => o.playerId && o.playerId !== "p0")?.id ?? d.options[0]!.id] };
        else if (d.kind === "chooseCards") answer = { optionIds: d.options.slice(0, d.min).map((o) => o.id) };
        else if (d.kind === "declareAttackers") {
          const defender = d.options.find((o) => o.playerId)!.id;
          answer = { attacks: Object.fromEntries(d.options.filter((o) => o.cardId).map((o) => [o.id, defender])) };
        } else if (d.kind === "declareBlockers") answer = { blocks: {} };
        queueMicrotask(() => table.send({ type: "answer", decisionId: d.id, answer }));
      }
    });
  });

  table.connect();
  const timeout = new Promise<void>((_, reject) => setTimeout(() => reject(new Error("game did not finish")), 20000));
  await Promise.race([done, timeout]);
  table.close();
  return { snapshot: snapshot as GameSnapshot | null, events, decisions, errors };
}

describe("demo table", () => {
  it.each([2, 3, 4] as const)("plays a %i-player game to a winner", async (players) => {
    const { snapshot, events, decisions, errors } = await playOut(players, 1234 + players);
    expect(errors).toBe(0);
    expect(snapshot?.winnerId).toBeTruthy();
    expect(snapshot?.endReason).toBeTruthy();
    expect(events.some((e) => e.kind === "attack")).toBe(true);
    expect(events.some((e) => e.kind === "gameOver")).toBe(true);
    expect(decisions.some((d) => d.kind === "declareAttackers")).toBe(true);
    // Every decision explains itself in words.
    for (const d of decisions) expect(d.prompt.length).toBeGreaterThan(3);
  }, 30000);

  it("only shows your own hand", async () => {
    const table = new MockTable({ players: 3, pace: 0, seed: 7 });
    const first = await new Promise<GameSnapshot>((resolve) => {
      table.onMessage((m) => {
        if (m.type === "snapshot") resolve(m.snapshot);
      });
      table.connect();
    });
    table.close();
    expect(first.players[0]!.hand).toHaveLength(7);
    expect(first.players[1]!.hand).toBeUndefined();
    expect(first.players[1]!.handCount).toBe(7);
  });
});
