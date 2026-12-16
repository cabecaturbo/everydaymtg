"use client";

import type { LobbyState } from "@everyday/protocol";
import { useState } from "react";
import { useGame } from "@/lib/game/store";
import { MusicPanel } from "../music/MusicPanel";

const MANA_BG: Record<string, string> = { W: "bg-mana-W", U: "bg-mana-U", B: "bg-mana-B", R: "bg-mana-R", G: "bg-mana-G" };
const FORMAT_LABEL = { commander: "Commander", modern: "Modern", standard: "Standard" } as const;

/** Before the first shuffle: who's here, which deck they brought, and whether they're ready. */
export function Lobby({ lobby }: { lobby: LobbyState }) {
  const setReady = useGame((s) => s.setReady);
  const startGame = useGame((s) => s.startGame);
  const me = lobby.seats.find((s) => s.id === lobby.you);
  const isHost = lobby.hostId === lobby.you;
  const everyoneReady = lobby.seats.length >= 2 && lobby.seats.every((s) => s.ready && s.deckProblems.length === 0);
  const startBlocker =
    lobby.engine === "missing"
      ? "The rules engine isn't connected to the table server yet."
      : lobby.seats.length < 2
        ? "Waiting for at least one more player."
        : !everyoneReady
          ? "Waiting for everyone to be ready."
          : null;

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto p-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        <div className="space-y-1">
          <p className="text-sm text-parchment-dim">
            {FORMAT_LABEL[lobby.format]}, {lobby.seats.length} of {lobby.maxSeats} seats taken
          </p>
          <h1 className="font-display text-4xl font-extrabold display-condensed">Table {lobby.tableCode}</h1>
          <InviteLink code={lobby.tableCode} />
        </div>

        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Seats">
          {lobby.seats.map((seat) => (
            <li key={seat.id} className={`rounded-2xl bg-black/25 p-4 shadow-inset ${seat.connected ? "" : "opacity-60"}`}>
              <div className="flex items-center gap-2">
                <span className={`h-3 w-3 rounded-full ${MANA_BG[seat.color]}`} aria-hidden />
                <span className="font-bold">{seat.name}</span>
                {seat.id === lobby.you && <span className="text-xs text-parchment-faint">you</span>}
                {seat.id === lobby.hostId && <span className="text-xs text-parchment-faint">opened the table</span>}
                <span className={`ml-auto text-sm ${seat.ready ? "text-parchment" : "text-parchment-faint"}`}>
                  {!seat.connected ? "Reconnecting…" : seat.ready ? "Ready" : "Not ready"}
                </span>
              </div>
              <p className="mt-2 text-sm text-parchment-dim">
                {seat.deckName ?? "No deck chosen"}
                {seat.commanders.length > 0 && !seat.commanders.includes(seat.deckName ?? "") && `, led by ${seat.commanders.join(" and ")}`}
              </p>
              {seat.deckProblems.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-sm text-danger">
                  {seat.deckProblems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          {Array.from({ length: Math.max(0, lobby.maxSeats - lobby.seats.length) }, (_, i) => (
            <li key={`empty-${i}`} className="rounded-2xl border border-dashed border-parchment/15 p-4 text-sm text-parchment-faint">
              Empty seat
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          {me && (
            <button className={me.ready ? "btn-quiet" : "btn-brass"} onClick={() => setReady(!me.ready)}>
              {me.ready ? "Not ready yet" : "I'm ready"}
            </button>
          )}
          {isHost && (
            <button className="btn-brass" disabled={Boolean(startBlocker)} onClick={startGame}>
              Start the game
            </button>
          )}
          {startBlocker && <p className="text-sm text-parchment-dim">{startBlocker}</p>}
        </div>
        {lobby.note && <p className="max-w-prose rounded-xl bg-black/20 p-3 text-sm text-parchment-dim">{lobby.note}</p>}
      </div>

      <aside className="min-h-[24rem] rounded-2xl bg-black/20" aria-label="Music">
        <MusicPanel />
      </aside>
    </div>
  );
}

function InviteLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="text-sm text-parchment-dim underline underline-offset-4 hover:text-parchment"
      onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/play/${code}`).then(() => setCopied(true))}
    >
      {copied ? "Invite link copied" : "Copy invite link"}
    </button>
  );
}
