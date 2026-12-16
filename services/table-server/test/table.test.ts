import type { DeckSubmission, GameSnapshot, LobbyState, ServerMessage } from "@everyday/protocol";
import { describe, expect, it } from "vitest";
import { checkDeck } from "../src/deckCheck.js";
import { missingEngine, type EngineFactory, type EngineGame, type EngineListener, type RulesEngine } from "../src/engine.js";
import { Table, type Connection } from "../src/table.js";

class FakeConnection implements Connection {
  messages: ServerMessage[] = [];
  closed: { code?: number; reason?: string } | null = null;
  send(message: ServerMessage) {
    this.messages.push(message);
  }
  close(code?: number, reason?: string) {
    this.closed = { code, reason };
  }
  last<T extends ServerMessage["type"]>(type: T) {
    return this.messages.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
  }
  lobby(): LobbyState {
    return this.last("lobby")!.lobby;
  }
}

function fakeEngines() {
  const made: Array<{ game?: EngineGame; listener: EngineListener; answers: unknown[]; conceded: string[] }> = [];
  const factory: EngineFactory = {
    status: "ready",
    create(listener) {
      const record = { listener, answers: [] as unknown[], conceded: [] as string[], game: undefined as EngineGame | undefined };
      made.push(record);
      const engine: RulesEngine = {
        start: (game) => (record.game = game),
        answer: (playerId, decisionId, answer) => record.answers.push({ playerId, decisionId, answer }),
        concede: (playerId) => record.conceded.push(playerId),
        stop: () => {},
      };
      return engine;
    },
  };
  return { factory, made };
}

function commanderDeck(name = "Trazyn"): DeckSubmission {
  return {
    name,
    format: "commander",
    commanders: ["Trazyn the Infinite"],
    cards: [
      { quantity: 1, name: "Trazyn the Infinite", section: "commander" },
      { quantity: 1, name: "Sol Ring", section: "main" },
      { quantity: 98, name: "Swamp", section: "main" },
    ],
  };
}

function join(table: Table, clientId: string, name: string, deck: DeckSubmission | undefined = commanderDeck(name)) {
  const connection = new FakeConnection();
  const seatId = table.join(connection, { type: "join", tableCode: table.code, playerName: name, clientId, format: "commander", deck });
  return { connection, seatId: seatId! };
}

const snapshotFor = (you: string): GameSnapshot => ({
  gameId: "g1",
  version: 1,
  format: "commander",
  round: 1,
  turnNumber: 1,
  activePlayerId: "p1",
  priorityPlayerId: "p1",
  step: "main1",
  turnOrder: ["p1", "p2"],
  players: [],
  stack: [],
  you,
  waiting: null,
});

describe("lobby", () => {
  it("seats players, makes the first one host, and shows each their own seat", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");

    expect(a.connection.messages[0]).toMatchObject({ type: "hello" });
    const lobbyA = a.connection.lobby();
    const lobbyB = b.connection.lobby();
    expect(lobbyA.seats.map((s) => s.name)).toEqual(["Spellblade", "Sam"]);
    expect(lobbyA.hostId).toBe(a.seatId);
    expect(lobbyA.you).toBe(a.seatId);
    expect(lobbyB.you).toBe(b.seatId);
    expect(lobbyA.maxSeats).toBe(4);
    expect(lobbyA.engine).toBe("missing");
    expect(lobbyA.note).toMatch(/rules engine/);
  });

  it("gives a reconnecting browser its old seat back instead of a new one", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    const a = join(table, "client-a", "Spellblade");
    table.handle(a.seatId, { type: "ready", ready: true });
    table.disconnect(a.seatId, a.connection);

    const again = join(table, "client-a", "Spellblade");
    expect(again.seatId).toBe(a.seatId);
    const lobby = again.connection.lobby();
    expect(lobby.seats).toHaveLength(1);
    expect(lobby.seats[0]).toMatchObject({ ready: true, connected: true });
  });

  it("drops a player who doesn't come back, and passes host on", async () => {
    const table = new Table("amber-goblin-tide", missingEngine, { lobbySeatGraceMs: 10 });
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");
    table.disconnect(a.seatId, a.connection);
    await new Promise((r) => setTimeout(r, 30));
    expect(b.connection.lobby().seats.map((s) => s.name)).toEqual(["Sam"]);
    expect(b.connection.lobby().hostId).toBe(b.seatId);
  });

  it("turns players away from a full table", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    for (const n of [1, 2, 3, 4]) join(table, `c${n}`, `P${n}`);
    const fifth = new FakeConnection();
    expect(table.join(fifth, { type: "join", tableCode: table.code, playerName: "Late", clientId: "c5", deck: commanderDeck() })).toBeNull();
    expect(fifth.last("error")?.message).toMatch(/full/);
    expect(fifth.closed).not.toBeNull();
  });

  it("won't mark a player ready while their deck has problems", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    const short = commanderDeck();
    short.cards[2]!.quantity = 90;
    const a = join(table, "client-a", "Spellblade", short);
    table.handle(a.seatId, { type: "ready", ready: true });
    const seat = a.connection.lobby().seats[0]!;
    expect(seat.ready).toBe(false);
    expect(seat.deckProblems[0]).toMatch(/92 cards/);
    expect(a.connection.last("error")?.message).toMatch(/92 cards/);
  });

  it("explains why the game can't start without a rules engine", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");
    table.handle(a.seatId, { type: "ready", ready: true });
    table.handle(b.seatId, { type: "ready", ready: true });
    table.handle(a.seatId, { type: "start" });
    expect(a.connection.last("error")?.message).toMatch(/rules engine/);
  });

  it("relays chat, trims it, and slows down floods", () => {
    const table = new Table("amber-goblin-tide", missingEngine);
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");
    table.handle(a.seatId, { type: "chat", text: "  gg   wp  " });
    expect(b.connection.last("chat")?.message).toMatchObject({ playerId: a.seatId, text: "gg wp" });
    for (let i = 0; i < 6; i++) table.handle(a.seatId, { type: "chat", text: `spam ${i}` });
    expect(a.connection.last("error")?.message).toMatch(/Slow down/);
    expect(b.connection.messages.filter((m) => m.type === "chat")).toHaveLength(5);
  });

  it("shares music with the server's clock and replays it to late joiners", () => {
    const table = new Table("amber-goblin-tide", missingEngine, { now: () => 1000 });
    const a = join(table, "client-a", "Spellblade");
    table.handle(a.seatId, {
      type: "music",
      music: { provider: "soundcloud", url: "https://soundcloud.com/x/y", playing: true, positionMs: 0, at: 5, sharedBy: "someone-else" },
    });
    const late = join(table, "client-b", "Sam");
    expect(late.connection.last("music")?.music).toMatchObject({ at: 1000, sharedBy: a.seatId });
  });
});

describe("in a game", () => {
  function startedTable() {
    const engines = fakeEngines();
    const table = new Table("amber-goblin-tide", engines.factory);
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");
    table.handle(a.seatId, { type: "ready", ready: true });
    table.handle(b.seatId, { type: "ready", ready: true });
    table.handle(a.seatId, { type: "start" });
    const engine = engines.made[0]!;
    return { table, a, b, engine };
  }

  it("only the host can start, and the engine gets every deck in seat order", () => {
    const engines = fakeEngines();
    const table = new Table("amber-goblin-tide", engines.factory);
    const a = join(table, "client-a", "Spellblade");
    const b = join(table, "client-b", "Sam");
    table.handle(a.seatId, { type: "ready", ready: true });
    table.handle(b.seatId, { type: "ready", ready: true });
    table.handle(b.seatId, { type: "start" });
    expect(engines.made).toHaveLength(0);
    expect(b.connection.last("error")?.message).toMatch(/opened the table/);

    table.handle(a.seatId, { type: "start" });
    expect(engines.made[0]!.game?.players.map((p) => [p.id, p.name, p.deck.name])).toEqual([
      [a.seatId, "Spellblade", "Spellblade"],
      [b.seatId, "Sam", "Sam"],
    ]);
  });

  it("sends each player only their own snapshot and decisions", () => {
    const { a, b, engine } = startedTable();
    engine.listener.snapshot(a.seatId, snapshotFor(a.seatId));
    engine.listener.snapshot(b.seatId, snapshotFor(b.seatId));
    engine.listener.decision(a.seatId, { id: "d1", kind: "priority", prompt: "Your main phase", options: [], min: 0, max: 0, cancellable: false } as never);

    expect(a.connection.messages.filter((m) => m.type === "snapshot").map((m) => (m as { snapshot: GameSnapshot }).snapshot.you)).toEqual([a.seatId]);
    expect(b.connection.messages.filter((m) => m.type === "snapshot").map((m) => (m as { snapshot: GameSnapshot }).snapshot.you)).toEqual([b.seatId]);
    expect(a.connection.last("decision")?.decision.id).toBe("d1");
    expect(b.connection.last("decision")).toBeUndefined();
  });

  it("forwards answers to the open decision only, once", () => {
    const { table, a, b, engine } = startedTable();
    engine.listener.decision(a.seatId, { id: "d1", kind: "priority", prompt: "Main phase", options: [], min: 0, max: 0, cancellable: false } as never);
    table.handle(b.seatId, { type: "answer", decisionId: "d1", answer: { pass: true } });
    table.handle(a.seatId, { type: "answer", decisionId: "wrong", answer: { pass: true } });
    table.handle(a.seatId, { type: "answer", decisionId: "d1", answer: { pass: true } });
    table.handle(a.seatId, { type: "answer", decisionId: "d1", answer: { pass: true } });
    expect(engine.answers).toEqual([{ playerId: a.seatId, decisionId: "d1", answer: { pass: true } }]);
  });

  it("replays the table and any waiting decision after a reconnect", () => {
    const { table, a, engine } = startedTable();
    engine.listener.snapshot(a.seatId, snapshotFor(a.seatId));
    engine.listener.decision(a.seatId, { id: "d2", kind: "declareBlockers", prompt: "Block?", options: [], min: 0, max: 0, cancellable: false } as never);
    table.disconnect(a.seatId, a.connection);

    const again = join(table, "client-a", "Spellblade");
    expect(again.seatId).toBe(a.seatId);
    expect(again.connection.last("snapshot")?.snapshot.you).toBe(a.seatId);
    expect(again.connection.last("decision")?.decision.id).toBe("d2");
  });

  it("keeps strangers out once the game has started", () => {
    const { table } = startedTable();
    const stranger = new FakeConnection();
    expect(table.join(stranger, { type: "join", tableCode: table.code, playerName: "Late", clientId: "zzz", deck: commanderDeck() })).toBeNull();
    expect(stranger.last("error")?.message).toMatch(/already started/);
  });

  it("limits private events to the players named", () => {
    const { a, b, engine } = startedTable();
    engine.listener.events([{ id: "e1", at: 1, kind: "draw", text: "You drew Sol Ring.", actorId: a.seatId }], [a.seatId]);
    engine.listener.events([{ id: "e2", at: 2, kind: "draw", text: "Spellblade drew a card.", actorId: a.seatId }], [b.seatId]);
    expect(a.connection.last("events")?.events[0]!.text).toBe("You drew Sol Ring.");
    expect(b.connection.last("events")?.events[0]!.text).toBe("Spellblade drew a card.");
  });

  it("returns to the lobby if the engine fails before the first deal", () => {
    const { table, a, engine } = startedTable();
    engine.listener.error("The rules engine couldn't load its card database.", true);
    expect(a.connection.last("error")).toMatchObject({ recoverable: false, message: expect.stringMatching(/card database/) });
    expect(a.connection.lobby().seats.every((s) => !s.ready)).toBe(true);
    const c = new FakeConnection();
    expect(table.join(c, { type: "join", tableCode: table.code, playerName: "Jo", clientId: "c", deck: commanderDeck() })).not.toBeNull();
  });

  it("sends everyone back to the lobby when the engine rejects a deck", () => {
    const { a, b, engine } = startedTable();
    engine.listener.deckProblems(b.seatId, ["Black Lotus is banned in Commander."]);
    expect(a.connection.last("error")?.message).toMatch(/Sam's deck can't be used: Black Lotus/);
    const seat = a.connection.lobby().seats.find((s) => s.id === b.seatId)!;
    expect(seat).toMatchObject({ ready: false, deckProblems: ["Black Lotus is banned in Commander."] });
  });
});

describe("deck check", () => {
  it("accepts a 100-card singleton Commander deck with any number of basics", () => {
    expect(checkDeck("commander", commanderDeck())).toEqual([]);
  });

  it("catches the usual mistakes", () => {
    expect(checkDeck("commander", undefined)).toEqual(["Choose a deck to play."]);
    expect(checkDeck("modern", commanderDeck())[0]).toMatch(/Commander deck/);
    const doubled = commanderDeck();
    doubled.cards[1]!.quantity = 2;
    doubled.cards[2]!.quantity = 97;
    expect(checkDeck("commander", doubled)).toEqual(["2 copies of Sol Ring; Commander allows one of each card."]);
  });

  it("checks 60-card formats", () => {
    const deck: DeckSubmission = {
      name: "Burn",
      format: "modern",
      commanders: [],
      cards: [
        { quantity: 5, name: "Lightning Bolt", section: "main" },
        { quantity: 20, name: "Mountain", section: "main" },
        { quantity: 30, name: "Relentless Rats", section: "main" },
        { quantity: 4, name: "Smash to Smithereens", section: "sideboard" },
        { quantity: 12, name: "Mountain", section: "sideboard" },
      ],
    };
    expect(checkDeck("modern", deck)).toEqual([
      "The main deck has 55 cards; Modern needs at least 60.",
      "The sideboard has 16 cards; the most allowed is 15.",
      "5 copies of Lightning Bolt; the most allowed is 4.",
    ]);
  });
});
