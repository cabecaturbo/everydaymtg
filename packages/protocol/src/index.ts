/**
 * Everyday MTG table protocol.
 *
 * The table server (which runs the rules engine) and every browser speak these
 * messages as JSON over a WebSocket. The server is the only side that knows
 * hidden information: each player's snapshot contains only what that player
 * may see.
 *
 * Design rules that the types enforce:
 * - Every decision says, in plain words, what the game needs and why.
 * - Every cost is spelled out in full (mana, tap, sacrifice, discard, life),
 *   with the card it comes from, including abilities borrowed from other cards.
 * - Events are separate from state, so the client can animate without ever
 *   holding up the game.
 */

export const PROTOCOL_VERSION = 1;

export type PlayerId = string;
export type CardId = string;

export type Format = "commander" | "modern" | "standard";

export type Zone =
  | "library"
  | "hand"
  | "battlefield"
  | "graveyard"
  | "exile"
  | "command"
  | "stack"
  | "sideboard";

export type Step =
  | "untap"
  | "upkeep"
  | "draw"
  | "main1"
  | "beginCombat"
  | "declareAttackers"
  | "declareBlockers"
  | "combatDamage"
  | "endCombat"
  | "main2"
  | "end"
  | "cleanup";

/** The order steps happen in, used by the step rail. */
export const STEP_ORDER: readonly Step[] = [
  "untap",
  "upkeep",
  "draw",
  "main1",
  "beginCombat",
  "declareAttackers",
  "declareBlockers",
  "combatDamage",
  "endCombat",
  "main2",
  "end",
  "cleanup",
];

export type ManaColor = "W" | "U" | "B" | "R" | "G" | "C";

export interface CardView {
  id: CardId;
  name: string;
  /** Scryfall card id, so the client can show the right printing. */
  scryfallId?: string;
  imageUrl?: string;
  manaCost?: string;
  typeLine: string;
  oracleText?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  controllerId: PlayerId;
  ownerId: PlayerId;
  tapped: boolean;
  faceDown?: boolean;
  summoningSick?: boolean;
  attacking?: PlayerId;
  blocking?: CardId;
  isToken?: boolean;
  isCommander?: boolean;
  attachedTo?: CardId;
  counters?: Record<string, number>;
  /** Set when the card's text differs from the printed card (borrowed or lost abilities). */
  textChanged?: boolean;
}

export interface PlayerView {
  id: PlayerId;
  name: string;
  /** One of the five mana colours, used for the player's accents. */
  color: Exclude<ManaColor, "C">;
  life: number;
  poison: number;
  handCount: number;
  libraryCount: number;
  /** Present only in the snapshot sent to this player. */
  hand?: CardView[];
  battlefield: CardView[];
  graveyard: CardView[];
  exile: CardView[];
  command: CardView[];
  /** Commander damage this player has taken, keyed by the commander's card id. */
  commanderDamage: Record<CardId, number>;
  commanderTax: number;
  manaPool: Partial<Record<ManaColor, number>>;
  landsPlayedThisTurn: number;
  landsAllowedThisTurn: number;
  connected: boolean;
  lost?: boolean;
}

export interface TargetRef {
  kind: "card" | "player" | "stack";
  id: string;
}

export interface StackItemView {
  id: string;
  controllerId: PlayerId;
  source: CardView;
  /** "Lightning Bolt deals 3 damage to any target." */
  text: string;
  targets: TargetRef[];
  isAbility: boolean;
}

/** One part of a cost. The client must show every part. */
export type CostPart =
  | { kind: "mana"; symbols: string }
  | { kind: "tap"; cardId: CardId; cardName: string }
  | { kind: "untap"; cardId: CardId; cardName: string }
  | { kind: "sacrifice"; description: string; cardIds?: CardId[]; includesCommander?: boolean }
  | { kind: "discard"; count: number; description?: string }
  | { kind: "life"; amount: number }
  | { kind: "exile"; description: string }
  | { kind: "removeCounters"; counter: string; count: number }
  | { kind: "other"; text: string };

export interface CostView {
  parts: CostPart[];
  sourceCardId?: CardId;
  sourceName?: string;
  /** For borrowed abilities: the card the ability really comes from, e.g. "Arcbound Ravager (in your graveyard)". */
  grantedBy?: string;
}

export interface DecisionOption {
  id: string;
  label: string;
  detail?: string;
  cardId?: CardId;
  playerId?: PlayerId;
  cost?: CostView;
  /** Options that would hurt the player (e.g. sacrificing their commander) are flagged so the UI can warn. */
  warning?: string;
}

export type DecisionKind =
  | "priority"
  | "chooseTargets"
  | "chooseMode"
  | "chooseAbility"
  | "payCost"
  | "declareAttackers"
  | "declareBlockers"
  | "mulligan"
  | "orderTriggers"
  | "chooseCards"
  | "chooseColor"
  | "yesNo"
  | "chooseNumber";

export interface Decision {
  id: string;
  kind: DecisionKind;
  /** What the game needs, in plain words. Shown large on the board. */
  prompt: string;
  /** Why it is asking, e.g. "Niv-Mizzet is on the stack." */
  why?: string;
  options: DecisionOption[];
  min: number;
  max: number;
  cancellable: boolean;
  cost?: CostView;
  sourceCardId?: CardId;
  /** Priority only: cards and abilities the player can use right now. */
  playable?: CardId[];
  /** Priority only: what passing does, e.g. "Go to combat" or "Let Lightning Bolt resolve". */
  passLabel?: string;
  /** Numbers for chooseNumber. */
  range?: { min: number; max: number };
  /** Set when the table's response timer applies. */
  expiresAt?: number;
}

export interface Answer {
  optionIds?: string[];
  number?: number;
  bool?: boolean;
  /** Priority: pass. */
  pass?: boolean;
  /** Back out of a cast or activation that hasn't been paid for. */
  cancel?: boolean;
  /** Attackers: map of attacking card id to defending player id. */
  attacks?: Record<CardId, PlayerId>;
  /** Blockers: map of blocking card id to attacking card id. */
  blocks?: Record<CardId, CardId>;
}

export interface WaitingInfo {
  playerId: PlayerId;
  /** "choosing blockers" */
  doing: string;
  since: number;
}

export interface GameSnapshot {
  gameId: string;
  version: number;
  format: Format;
  /** Round number: goes up once every player has taken a turn. */
  round: number;
  turnNumber: number;
  activePlayerId: PlayerId;
  priorityPlayerId: PlayerId | null;
  step: Step;
  /** Seat order, starting from the player who went first. */
  turnOrder: PlayerId[];
  players: PlayerView[];
  stack: StackItemView[];
  you: PlayerId;
  waiting: WaitingInfo | null;
  winnerId?: PlayerId;
  /** How the game ended, in plain words: "21 commander damage from Trazyn the Infinite". */
  endReason?: string;
}

export type GameEventKind =
  | "turnStart"
  | "stepChange"
  | "draw"
  | "playLand"
  | "cast"
  | "activate"
  | "trigger"
  | "resolve"
  | "counter"
  | "move"
  | "tap"
  | "untap"
  | "attack"
  | "block"
  | "damage"
  | "lifeChange"
  | "counters"
  | "token"
  | "shuffle"
  | "reveal"
  | "pass"
  | "mulligan"
  | "playerLost"
  | "gameOver"
  | "log";

export interface GameEvent {
  id: string;
  at: number;
  kind: GameEventKind;
  /** A complete plain-language sentence for the log: "Sam cast Lightning Bolt targeting you." */
  text: string;
  actorId?: PlayerId;
  cardIds?: CardId[];
  targetIds?: string[];
  amount?: number;
  from?: Zone;
  to?: Zone;
  /** Several mana taps can be grouped into one log line. */
  groupKey?: string;
}

export type MusicProvider = "soundcloud" | "spotify";

export interface MusicState {
  provider: MusicProvider;
  /** SoundCloud track or playlist URL, or a Spotify playlist/album URI. */
  url: string;
  playing: boolean;
  /** Position in ms at the moment `at` (server clock). */
  positionMs: number;
  at: number;
  sharedBy: PlayerId;
}

export interface StopSettings {
  /** Steps where the player always wants a chance to act, on their own turn. */
  ownTurn: Step[];
  /** Steps where the player always wants a chance to act, on others' turns. */
  othersTurns: Step[];
  /** Card names whose optional abilities should never cause a stop. */
  ignoreCards: string[];
}

export interface TableSettings {
  format: Format;
  maxPlayers: 2 | 3 | 4;
  startingLife: number;
  /** Auto-pass for idle players when they could respond: null for off. */
  responseTimerSeconds: 5 | 10 | null;
  turnCoachDefault: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: PlayerId;
  text: string;
  at: number;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** One chair at the table before the game starts. */
export interface LobbySeat {
  id: PlayerId;
  name: string;
  color: Exclude<ManaColor, "C">;
  deckName?: string;
  commanders: string[];
  /** Plain-language reasons the deck can't be used, from the server's own check. */
  deckProblems: string[];
  ready: boolean;
  connected: boolean;
}

/** The table before the first shuffle: who's sitting where, and whether everyone's ready. */
export interface LobbyState {
  tableCode: string;
  format: Format;
  hostId: PlayerId;
  you: PlayerId;
  seats: LobbySeat[];
  maxSeats: number;
  /** "missing" until the rules engine is wired into the table server. */
  engine: "ready" | "missing";
  note?: string;
}

export type ServerMessage =
  | { type: "hello"; protocolVersion: number; serverTime: number }
  | { type: "lobby"; lobby: LobbyState }
  | { type: "snapshot"; snapshot: GameSnapshot }
  | { type: "events"; events: GameEvent[] }
  | { type: "decision"; decision: Decision }
  | { type: "decisionCleared"; decisionId: string; reason?: string }
  | { type: "chat"; message: ChatMessage }
  | { type: "music"; music: MusicState | null }
  | { type: "error"; message: string; recoverable: boolean };

/**
 * The deck a player brings to the table. Sent in full on join, so the table
 * server never needs to reach into anyone's saved decks. Set code and
 * collector number let the engine pick the exact printing; the name alone is
 * enough for the rules.
 */
export interface DeckSubmission {
  name: string;
  format: Format;
  commanders: string[];
  cards: Array<{
    quantity: number;
    name: string;
    section: "commander" | "main" | "sideboard";
    set?: string;
    collectorNumber?: string;
  }>;
}

export type ClientMessage =
  | {
      type: "join";
      tableCode: string;
      playerName: string;
      /**
       * Random id kept in this browser, so a dropped connection rejoins the
       * same seat instead of taking a new one.
       */
      clientId: string;
      /** Only used by whoever opens the table; everyone else plays its format. */
      format?: Format;
      deck?: DeckSubmission;
      /** Supabase access token, once accounts are switched on. */
      authToken?: string;
    }
  | { type: "ready"; ready: boolean }
  | { type: "start" }
  | { type: "answer"; decisionId: string; answer: Answer }
  | { type: "chat"; text: string }
  | { type: "setStops"; stops: StopSettings }
  | { type: "music"; music: MusicState | null }
  | { type: "concede" }
  | { type: "ping"; clientTime: number };

/** Anything that can carry protocol messages: a WebSocket, or the in-browser demo table. */
export interface TableTransport {
  connect(): void;
  send(message: ClientMessage): void;
  /** Returns an unsubscribe function. */
  onMessage(listener: (message: ServerMessage) => void): () => void;
  onStatus(listener: (status: TransportStatus) => void): () => void;
  close(): void;
}

export type TransportStatus = "connecting" | "open" | "reconnecting" | "closed";

export const DEFAULT_STOPS: StopSettings = {
  ownTurn: ["main1", "declareAttackers", "main2"],
  othersTurns: [],
  ignoreCards: [],
};

export function startingLifeFor(format: Format): number {
  return format === "commander" ? 40 : 20;
}

/** Human words for each step, used by the step rail and the log. */
export const STEP_LABELS: Record<Step, string> = {
  untap: "Untap",
  upkeep: "Upkeep",
  draw: "Draw",
  main1: "Main 1",
  beginCombat: "Combat",
  declareAttackers: "Attackers",
  declareBlockers: "Blockers",
  combatDamage: "Damage",
  endCombat: "End combat",
  main2: "Main 2",
  end: "End",
  cleanup: "Cleanup",
};

/** Describe a cost in one plain sentence, e.g. "{2}{B}, tap Trazyn, sacrifice an artifact". */
export function describeCost(cost: CostView): string {
  const parts = cost.parts.map((part) => {
    switch (part.kind) {
      case "mana":
        return part.symbols;
      case "tap":
        return `tap ${part.cardName}`;
      case "untap":
        return `untap ${part.cardName}`;
      case "sacrifice":
        return `sacrifice ${part.description}`;
      case "discard":
        return part.description ?? `discard ${part.count === 1 ? "a card" : `${part.count} cards`}`;
      case "life":
        return `pay ${part.amount} life`;
      case "exile":
        return `exile ${part.description}`;
      case "removeCounters":
        return `remove ${part.count} ${part.counter} counter${part.count === 1 ? "" : "s"}`;
      case "other":
        return part.text;
    }
  });
  return parts.join(", ");
}
