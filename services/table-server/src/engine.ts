import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import type { Answer, Decision, DeckSubmission, Format, GameEvent, GameSnapshot, PlayerId } from "@everyday/protocol";

/**
 * The seam between the table server and the rules. The table server owns
 * everything social (seats, chat, music, reconnects); a RulesEngine owns the
 * game. The engine sees every hidden card; the table server only forwards
 * what each player is allowed to see, because the engine hands it one
 * snapshot per player.
 */
export interface RulesEngine {
  start(game: EngineGame): void;
  answer(playerId: PlayerId, decisionId: string, answer: Answer): void;
  concede(playerId: PlayerId): void;
  stop(): void;
}

export interface EngineGame {
  gameId: string;
  format: Format;
  /** In seat order. The engine decides who goes first and reports it in turnOrder. */
  players: Array<{ id: PlayerId; name: string; deck: DeckSubmission }>;
}

export interface EngineListener {
  /** A snapshot for one player only: their own hand, everyone else's hand as a count. */
  snapshot(playerId: PlayerId, snapshot: GameSnapshot): void;
  decision(playerId: PlayerId, decision: Decision): void;
  decisionCleared(playerId: PlayerId, decisionId: string, reason?: string): void;
  /** Log events. `playerIds` limits who sees them (a card drawn is only named to its owner). */
  events(events: GameEvent[], playerIds?: PlayerId[]): void;
  gameOver(result: { winnerId?: PlayerId; reason: string }): void;
  /** The engine rejected a deck before the game began. */
  deckProblems(playerId: PlayerId, problems: string[]): void;
  error(message: string, fatal: boolean): void;
}

export interface EngineFactory {
  /** "missing" while no rules engine is configured; the lobby says so and Start stays off. */
  readonly status: "ready" | "missing";
  readonly note?: string;
  create(listener: EngineListener): RulesEngine;
}

export const missingEngine: EngineFactory = {
  status: "missing",
  note:
    "This table server has no rules engine yet, so games can't start. You can still gather, chat and share music. " +
    "Setting RULES_ENGINE_CMD to the XMage rules bridge turns games on (see services/rules-bridge).",
  create() {
    throw new Error("No rules engine is configured.");
  },
};

// ---------------------------------------------------------------------------
// ProcessEngine: runs the rules bridge as a child process and talks to it in
// JSON lines on stdin/stdout. One process per game, so a crash in one game
// never takes down another table. The message shapes are in docs/RULES_BRIDGE.md.
// ---------------------------------------------------------------------------

export type ToBridge =
  | { type: "start"; game: EngineGame }
  | { type: "answer"; playerId: PlayerId; decisionId: string; answer: Answer }
  | { type: "concede"; playerId: PlayerId }
  | { type: "stop" };

export type FromBridge =
  | { type: "ready"; engine: string; version?: string }
  | { type: "snapshot"; playerId: PlayerId; snapshot: GameSnapshot }
  | { type: "decision"; playerId: PlayerId; decision: Decision }
  | { type: "decisionCleared"; playerId: PlayerId; decisionId: string; reason?: string }
  | { type: "events"; events: GameEvent[]; playerIds?: PlayerId[] }
  | { type: "deckProblems"; playerId: PlayerId; problems: string[] }
  | { type: "gameOver"; winnerId?: PlayerId; reason: string }
  | { type: "error"; message: string; fatal: boolean };

export function processEngine(command: string): EngineFactory {
  return {
    status: "ready",
    create(listener) {
      return new ProcessEngine(command, listener);
    },
  };
}

class ProcessEngine implements RulesEngine {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stopped = false;

  constructor(
    private readonly command: string,
    private readonly listener: EngineListener,
  ) {}

  start(game: EngineGame) {
    const child = spawn(this.command, { shell: true, stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    createInterface({ input: child.stdout }).on("line", (line) => this.receive(line));
    createInterface({ input: child.stderr }).on("line", (line) => console.error(`[rules ${game.gameId}] ${line}`));
    child.on("exit", (code) => {
      if (!this.stopped) this.listener.error(`The rules engine stopped unexpectedly (exit ${code ?? "signal"}).`, true);
    });
    child.on("error", (err) => this.listener.error(`Couldn't start the rules engine: ${err.message}`, true));
    this.send({ type: "start", game });
  }

  answer(playerId: PlayerId, decisionId: string, answer: Answer) {
    this.send({ type: "answer", playerId, decisionId, answer });
  }

  concede(playerId: PlayerId) {
    this.send({ type: "concede", playerId });
  }

  stop() {
    this.stopped = true;
    this.send({ type: "stop" });
    const child = this.child;
    setTimeout(() => child?.kill(), 2000).unref();
  }

  private send(message: ToBridge) {
    if (this.child?.stdin.writable) this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private receive(line: string) {
    let message: FromBridge;
    try {
      message = JSON.parse(line) as FromBridge;
    } catch {
      console.error(`[rules] ignored a line that isn't JSON: ${line.slice(0, 200)}`);
      return;
    }
    dispatch(message, this.listener);
  }
}

/** Shared by ProcessEngine and tests: route one bridge message to the listener. */
export function dispatch(message: FromBridge, listener: EngineListener) {
  switch (message.type) {
    case "snapshot":
      return listener.snapshot(message.playerId, message.snapshot);
    case "decision":
      return listener.decision(message.playerId, message.decision);
    case "decisionCleared":
      return listener.decisionCleared(message.playerId, message.decisionId, message.reason);
    case "events":
      return listener.events(message.events, message.playerIds);
    case "deckProblems":
      return listener.deckProblems(message.playerId, message.problems);
    case "gameOver":
      return listener.gameOver({ winnerId: message.winnerId, reason: message.reason });
    case "error":
      return listener.error(message.message, message.fatal);
    case "ready":
      return;
  }
}
