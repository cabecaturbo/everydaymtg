import { randomUUID } from "node:crypto";
import {
  PROTOCOL_VERSION,
  type ChatMessage,
  type ClientMessage,
  type Decision,
  type DeckSubmission,
  type Format,
  type GameSnapshot,
  type LobbySeat,
  type LobbyState,
  type MusicState,
  type PlayerView,
  type ServerMessage,
} from "@everyday/protocol";
import { checkDeck } from "./deckCheck.js";
import type { EngineFactory, EngineListener, RulesEngine } from "./engine.js";

/** Anything that can carry messages to one browser. A WebSocket in production, an array in tests. */
export interface Connection {
  send(message: ServerMessage): void;
  close(code?: number, reason?: string): void;
}

type JoinMessage = Extract<ClientMessage, { type: "join" }>;

interface Seat {
  id: string;
  clientId: string;
  name: string;
  color: PlayerView["color"];
  deck?: DeckSubmission;
  deckProblems: string[];
  ready: boolean;
  connection: Connection | null;
  /** Drops a disconnected player from the lobby if they don't come back. */
  leaveTimer?: NodeJS.Timeout;
  chatTimes: number[];
  /** Last thing the engine sent this player, replayed on reconnect. */
  snapshot?: GameSnapshot;
  decision?: Decision;
}

export interface TableOptions {
  /** How long a disconnected player keeps their lobby seat. */
  lobbySeatGraceMs?: number;
  now?: () => number;
}

const COLORS: PlayerView["color"][] = ["B", "R", "U", "G", "W"];
const MAX_SEATS: Record<Format, number> = { commander: 4, modern: 2, standard: 2 };

export class Table {
  readonly code: string;
  format: Format | null = null;
  private seats: Seat[] = [];
  private hostId: string | null = null;
  private engine: RulesEngine | null = null;
  private phase: "lobby" | "playing" | "over" = "lobby";
  private music: MusicState | null = null;
  private chat: ChatMessage[] = [];
  private nextSeat = 1;
  private readonly grace: number;
  private readonly now: () => number;
  lastActivity: number;

  constructor(
    code: string,
    private readonly engines: EngineFactory,
    options: TableOptions = {},
  ) {
    this.code = code;
    this.grace = options.lobbySeatGraceMs ?? 120_000;
    this.now = options.now ?? Date.now;
    this.lastActivity = this.now();
  }

  get connectedCount() {
    return this.seats.filter((s) => s.connection).length;
  }

  get isEmpty() {
    return this.seats.length === 0;
  }

  /** Returns the seat id, or null when the player can't sit down (the connection is told why). */
  join(connection: Connection, message: JoinMessage): string | null {
    this.lastActivity = this.now();
    connection.send({ type: "hello", protocolVersion: PROTOCOL_VERSION, serverTime: this.now() });

    // Coming back after a dropped connection: same browser, same seat.
    const existing = this.seats.find((s) => s.clientId === message.clientId);
    if (existing) {
      if (existing.connection && existing.connection !== connection) existing.connection.close(4000, "Opened in another tab");
      existing.connection = connection;
      clearTimeout(existing.leaveTimer);
      if (this.phase === "lobby") this.updateDeck(existing, message);
      this.replay(existing);
      this.broadcastLobby();
      return existing.id;
    }

    if (this.phase !== "lobby") return this.refuse(connection, "That game has already started. Ask for a new table code.");
    this.format ??= message.format ?? message.deck?.format ?? "commander";
    if (this.seats.length >= MAX_SEATS[this.format]) {
      return this.refuse(connection, `This table is full (${MAX_SEATS[this.format]} players).`);
    }

    const seat: Seat = {
      id: `p${this.nextSeat++}`,
      clientId: message.clientId,
      name: cleanName(message.playerName, this.seats.length + 1),
      color: COLORS[this.seats.length % COLORS.length]!,
      deckProblems: [],
      ready: false,
      connection,
      chatTimes: [],
    };
    this.updateDeck(seat, message);
    this.seats.push(seat);
    this.hostId ??= seat.id;
    this.replay(seat);
    this.broadcastLobby();
    return seat.id;
  }

  handle(seatId: string, message: ClientMessage) {
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat) return;
    this.lastActivity = this.now();
    switch (message.type) {
      case "ready":
        if (this.phase !== "lobby") return;
        seat.ready = message.ready && seat.deckProblems.length === 0;
        if (message.ready && seat.deckProblems.length) this.sendTo(seat, { type: "error", message: seat.deckProblems[0]!, recoverable: true });
        this.broadcastLobby();
        return;
      case "start":
        return this.start(seat);
      case "answer":
        if (this.phase !== "playing" || seat.decision?.id !== message.decisionId) return;
        seat.decision = undefined;
        this.engine?.answer(seat.id, message.decisionId, message.answer);
        return;
      case "concede":
        if (this.phase === "playing") this.engine?.concede(seat.id);
        else if (this.phase === "lobby") this.leave(seat);
        return;
      case "chat":
        return this.addChat(seat, message.text);
      case "music":
        this.music = message.music ? { ...message.music, at: this.now(), sharedBy: seat.id } : null;
        this.broadcast({ type: "music", music: this.music });
        return;
      case "setStops":
        // Stops are applied in the browser today; the engine will read them once it can auto-pass.
        return;
      case "ping":
      case "join":
        return;
    }
  }

  disconnect(seatId: string, connection: Connection) {
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat || seat.connection !== connection) return;
    seat.connection = null;
    this.lastActivity = this.now();
    if (this.phase === "lobby") {
      seat.leaveTimer = setTimeout(() => this.leave(seat), this.grace);
      seat.leaveTimer.unref?.();
    }
    this.broadcastLobby();
  }

  close() {
    this.engine?.stop();
    for (const seat of this.seats) {
      clearTimeout(seat.leaveTimer);
      seat.connection?.close(1001, "Table closed");
    }
  }

  // --- Lobby -----------------------------------------------------------------

  private updateDeck(seat: Seat, message: JoinMessage) {
    if (message.deck) seat.deck = message.deck;
    seat.deckProblems = checkDeck(this.format!, seat.deck);
    if (seat.deckProblems.length) seat.ready = false;
  }

  private leave(seat: Seat) {
    clearTimeout(seat.leaveTimer);
    this.seats = this.seats.filter((s) => s !== seat);
    seat.connection?.close(1000, "Left the table");
    if (this.hostId === seat.id) this.hostId = this.seats[0]?.id ?? null;
    this.broadcastLobby();
  }

  private start(seat: Seat) {
    if (this.phase !== "lobby") return;
    const problem =
      seat.id !== this.hostId
        ? "Only the player who opened the table can start the game."
        : this.engines.status === "missing"
          ? "The rules engine isn't connected yet, so the game can't start."
          : this.seats.length < 2
            ? "You need at least two players."
            : this.seats.some((s) => !s.ready)
              ? "Everyone needs to be ready first."
              : null;
    if (problem) {
      this.sendTo(seat, { type: "error", message: problem, recoverable: true });
      return;
    }

    this.phase = "playing";
    try {
      this.engine = this.engines.create(this.listener());
      this.engine.start({
        gameId: randomUUID(),
        format: this.format!,
        players: this.seats.map((s) => ({ id: s.id, name: s.name, deck: s.deck! })),
      });
    } catch (err) {
      this.phase = "lobby";
      this.engine = null;
      this.broadcast({ type: "error", message: `The game couldn't start: ${(err as Error).message}`, recoverable: true });
    }
    this.broadcastLobby();
  }

  private addChat(seat: Seat, raw: string) {
    const text = raw.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!text) return;
    const now = this.now();
    seat.chatTimes = seat.chatTimes.filter((t) => now - t < 5000);
    if (seat.chatTimes.length >= 5) {
      this.sendTo(seat, { type: "error", message: "Slow down a little; that's a lot of messages at once.", recoverable: true });
      return;
    }
    seat.chatTimes.push(now);
    const message: ChatMessage = { id: randomUUID(), playerId: seat.id, text, at: now };
    this.chat = [...this.chat, message].slice(-100);
    this.broadcast({ type: "chat", message });
  }

  lobbyFor(seat: Seat): LobbyState {
    return {
      tableCode: this.code,
      format: this.format ?? "commander",
      hostId: this.hostId ?? seat.id,
      you: seat.id,
      seats: this.seats.map(
        (s): LobbySeat => ({
          id: s.id,
          name: s.name,
          color: s.color,
          deckName: s.deck?.name,
          commanders: s.deck?.commanders ?? [],
          deckProblems: s.deckProblems,
          ready: s.ready,
          connected: Boolean(s.connection),
        }),
      ),
      maxSeats: MAX_SEATS[this.format ?? "commander"],
      engine: this.engines.status,
      note: this.engines.status === "missing" ? this.engines.note : undefined,
    };
  }

  private broadcastLobby() {
    for (const seat of this.seats) this.sendTo(seat, { type: "lobby", lobby: this.lobbyFor(seat) });
  }

  /** Everything a (re)connecting player needs to see the table as it is now. */
  private replay(seat: Seat) {
    for (const message of this.chat.slice(-30)) this.sendTo(seat, { type: "chat", message });
    if (this.music) this.sendTo(seat, { type: "music", music: this.music });
    if (seat.snapshot) this.sendTo(seat, { type: "snapshot", snapshot: seat.snapshot });
    if (seat.decision) this.sendTo(seat, { type: "decision", decision: seat.decision });
  }

  // --- Engine ----------------------------------------------------------------

  private listener(): EngineListener {
    const bySeat = (id: string) => this.seats.find((s) => s.id === id);
    return {
      snapshot: (playerId, snapshot) => {
        const seat = bySeat(playerId);
        if (!seat) return;
        seat.snapshot = snapshot;
        this.sendTo(seat, { type: "snapshot", snapshot });
      },
      decision: (playerId, decision) => {
        const seat = bySeat(playerId);
        if (!seat) return;
        seat.decision = decision;
        this.sendTo(seat, { type: "decision", decision });
      },
      decisionCleared: (playerId, decisionId, reason) => {
        const seat = bySeat(playerId);
        if (!seat) return;
        if (seat.decision?.id === decisionId) seat.decision = undefined;
        this.sendTo(seat, { type: "decisionCleared", decisionId, reason });
      },
      events: (events, playerIds) => {
        for (const seat of this.seats) {
          if (!playerIds || playerIds.includes(seat.id)) this.sendTo(seat, { type: "events", events });
        }
      },
      gameOver: () => {
        // The final snapshot carries the winner and reason; the engine sends it just before this.
        this.phase = "over";
        this.engine?.stop();
      },
      deckProblems: (playerId, problems) => {
        const seat = bySeat(playerId);
        if (!seat) return;
        seat.deckProblems = problems;
        seat.ready = false;
        this.phase = "lobby";
        this.engine?.stop();
        this.engine = null;
        this.broadcast({ type: "error", message: `${seat.name}'s deck can't be used: ${problems[0] ?? "see the lobby"}.`, recoverable: true });
        this.broadcastLobby();
      },
      error: (message, fatal) => {
        this.broadcast({ type: "error", message, recoverable: !fatal });
        if (!fatal) return;
        this.engine?.stop();
        this.engine = null;
        if (this.seats.some((s) => s.snapshot)) {
          this.phase = "over";
        } else {
          // Failed before the first card was dealt: back to the lobby to try again.
          this.phase = "lobby";
          for (const seat of this.seats) seat.ready = false;
          this.broadcastLobby();
        }
      },
    };
  }

  // --- Sending ---------------------------------------------------------------

  private sendTo(seat: Seat, message: ServerMessage) {
    seat.connection?.send(message);
  }

  private broadcast(message: ServerMessage) {
    for (const seat of this.seats) this.sendTo(seat, message);
  }

  private refuse(connection: Connection, message: string): null {
    connection.send({ type: "error", message, recoverable: false });
    connection.close(4001, message.slice(0, 120));
    return null;
  }
}

function cleanName(raw: string, n: number) {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 24);
  return name || `Player ${n}`;
}

/** Same rule as the web app: three lowercase words joined by hyphens. */
export function validTableCode(code: string) {
  return /^[a-z]{2,10}-[a-z]{2,10}-[a-z]{2,10}$/.test(code);
}
