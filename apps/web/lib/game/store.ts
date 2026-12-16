"use client";

import type {
  Answer,
  ChatMessage,
  Decision,
  GameEvent,
  GameSnapshot,
  LobbyState,
  MusicState,
  ServerMessage,
  TableTransport,
  TransportStatus,
} from "@everyday/protocol";
import { create } from "zustand";
import { sfx } from "../sound";

export interface LogLine {
  id: string;
  text: string;
  kind: GameEvent["kind"];
  actorId?: string;
  at: number;
  groupKey?: string;
  /** How many events were folded into this line (mana taps). */
  repeat: number;
}

export interface DamagePop {
  id: string;
  targetId: string;
  amount: number;
  heal?: boolean;
}

export type Moment = { id: string; kind: "yourTurn" | "respond"; title: string; subtitle?: string } | null;

interface GameState {
  status: TransportStatus | "idle";
  lobby: LobbyState | null;
  snapshot: GameSnapshot | null;
  decision: Decision | null;
  log: LogLine[];
  pops: DamagePop[];
  moment: Moment;
  chat: ChatMessage[];
  music: MusicState | null;
  error: string | null;
  /** Card the player is hovering, for the fixed preview panel. */
  previewCardId: string | null;

  connect: (transport: TableTransport) => () => void;
  answer: (answer: Answer) => void;
  sendChat: (text: string) => void;
  shareMusic: (music: MusicState | null) => void;
  concede: () => void;
  setReady: (ready: boolean) => void;
  startGame: () => void;
  clearMoment: () => void;
  clearPop: (id: string) => void;
  setPreview: (cardId: string | null) => void;
}

let transportRef: TableTransport | null = null;
let popId = 0;

export const useGame = create<GameState>()((set, get) => ({
  status: "idle",
  lobby: null,
  snapshot: null,
  decision: null,
  log: [],
  pops: [],
  moment: null,
  chat: [],
  music: null,
  error: null,
  previewCardId: null,

  connect(transport) {
    transportRef?.close();
    transportRef = transport;
    set({ status: "connecting", lobby: null, snapshot: null, decision: null, log: [], pops: [], moment: null, chat: [], error: null });
    const offMessage = transport.onMessage((message) => handle(message));
    const offStatus = transport.onStatus((status) => set({ status }));
    transport.connect();
    return () => {
      offMessage();
      offStatus();
      transport.close();
      if (transportRef === transport) transportRef = null;
    };
  },

  answer(answer) {
    const decision = get().decision;
    if (!decision || !transportRef) return;
    set({ decision: null });
    transportRef.send({ type: "answer", decisionId: decision.id, answer });
  },

  sendChat(text) {
    transportRef?.send({ type: "chat", text });
  },

  shareMusic(music) {
    transportRef?.send({ type: "music", music });
  },

  concede() {
    transportRef?.send({ type: "concede" });
  },

  setReady(ready) {
    transportRef?.send({ type: "ready", ready });
  },

  startGame() {
    transportRef?.send({ type: "start" });
  },

  clearMoment: () => set({ moment: null }),
  clearPop: (id) => set((s) => ({ pops: s.pops.filter((p) => p.id !== id) })),
  setPreview: (cardId) => set({ previewCardId: cardId }),
}));

function handle(message: ServerMessage) {
  const set = useGame.setState;
  const get = useGame.getState;
  switch (message.type) {
    case "snapshot": {
      const previous = get().snapshot;
      const next = message.snapshot;
      set({ snapshot: next });
      const becameMyTurn =
        next.activePlayerId === next.you && (previous?.activePlayerId !== next.you || previous?.turnNumber !== next.turnNumber);
      if (becameMyTurn && !next.winnerId && next.turnNumber > 0) {
        const me = next.players.find((p) => p.id === next.you);
        const commander = me?.command[0]?.name ?? me?.battlefield.find((c) => c.isCommander)?.name;
        set({ moment: { id: `turn-${next.turnNumber}`, kind: "yourTurn", title: "Your turn", subtitle: commander } });
        sfx.yourTurn();
        notifyIfHidden("Your turn", "The table is waiting on you.");
      }
      if (next.winnerId && !previous?.winnerId && next.winnerId === next.you) sfx.win();
      break;
    }
    case "decision": {
      const decision = message.decision;
      const snap = get().snapshot;
      set({ decision });
      const othersTurn = snap && snap.activePlayerId !== snap.you;
      if (othersTurn && (decision.kind === "priority" || decision.kind === "declareBlockers")) {
        set({ moment: { id: decision.id, kind: "respond", title: decision.kind === "declareBlockers" ? "Block?" : "Respond?", subtitle: decision.prompt } });
        sfx.respond();
        notifyIfHidden(decision.prompt, decision.why ?? "");
      }
      break;
    }
    case "decisionCleared":
      if (get().decision?.id === message.decisionId) set({ decision: null });
      break;
    case "events": {
      const lines = get().log.slice();
      const pops = get().pops.slice();
      const snap = get().snapshot;
      for (const event of message.events) {
        const last = lines.at(-1);
        if (event.groupKey && last && last.groupKey === event.groupKey) {
          lines[lines.length - 1] = { ...last, text: event.text, repeat: last.repeat + 1 };
        } else {
          lines.push({ id: event.id, text: event.text, kind: event.kind, actorId: event.actorId, at: event.at, groupKey: event.groupKey, repeat: 1 });
        }
        if ((event.kind === "damage" || event.kind === "lifeChange") && event.amount && event.targetIds?.length) {
          for (const targetId of event.targetIds) pops.push({ id: `pop${popId++}`, targetId, amount: event.amount, heal: event.kind === "lifeChange" });
        }
        if (event.kind === "lifeChange" && event.amount && event.actorId && !event.targetIds) {
          pops.push({ id: `pop${popId++}`, targetId: event.actorId, amount: event.amount, heal: true });
        }
        if (event.kind === "damage") sfx.damage();
        else if (event.kind === "cast") sfx.cast();
        else if (event.kind === "draw" && event.actorId === snap?.you) sfx.draw();
      }
      set({ log: lines.slice(-300), pops: pops.slice(-12) });
      break;
    }
    case "chat":
      set((s) => ({ chat: [...s.chat, message.message].slice(-200) }));
      break;
    case "music":
      set({ music: message.music });
      break;
    case "error":
      set({ error: message.message });
      break;
    case "lobby":
      set({ lobby: message.lobby });
      break;
    case "hello":
      break;
  }
}

function notifyIfHidden(title: string, body: string) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, tag: "everyday-mtg", silent: true });
  } catch {
    // Some browsers only allow notifications from a service worker. The tab title still flashes.
  }
}
