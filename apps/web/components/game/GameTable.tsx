"use client";

import type { GameSnapshot, TableTransport } from "@everyday/protocol";
import { LayoutGroup, MotionConfig } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useGame } from "@/lib/game/store";
import { speedFactor, useSettings } from "@/lib/settings";
import { DecisionBar } from "./DecisionBar";
import { Hand } from "./Hand";
import { useTableUi } from "./interaction";
import { Lobby } from "./Lobby";
import { GameOverOverlay, MomentOverlay } from "./Overlays";
import { PlayerPanel } from "./PlayerPanel";
import { SettingsMenu } from "./SettingsMenu";
import { SidePanel } from "./SidePanel";
import { StackView } from "./StackView";
import { StepRail } from "./StepRail";
import { Battlefield } from "./TableCard";

/**
 * The whole table. Takes a factory for its transport so the same screen runs
 * against the in-browser demo table or the real table server.
 */
export function GameTable({ createTransport, label }: { createTransport: () => TableTransport; label: string }) {
  const connect = useGame((s) => s.connect);
  const snapshot = useGame((s) => s.snapshot);
  const lobby = useGame((s) => s.lobby);
  const status = useGame((s) => s.status);
  const error = useGame((s) => s.error);
  const decision = useGame((s) => s.decision);
  const speed = useSettings((s) => s.animationSpeed);
  const [gameKey, setGameKey] = useState(0);

  useEffect(() => connect(createTransport()), [connect, createTransport, gameKey]);
  useTitleFlash(Boolean(decision));

  const factor = speedFactor(speed);

  return (
    <MotionConfig reducedMotion="user" transition={factor === 0 ? { duration: 0 } : undefined}>
      <div className="walnut flex h-dvh flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-4 px-4 py-2">
          <Link href="/" className="font-display text-lg font-extrabold display-condensed">
            Everyday MTG
          </Link>
          {snapshot ? <StepRail snapshot={snapshot} /> : <span className="text-sm text-parchment-dim">{label}</span>}
          <div className="flex items-center gap-2">
            {status === "reconnecting" && <span className="text-sm text-brass">Reconnecting…</span>}
            <SettingsMenu />
          </div>
        </header>

        {error && (
          <p role="alert" className="mx-4 mb-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm">
            {error}
          </p>
        )}

        <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
          <main className="felt relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-black/40 shadow-[inset_0_0_60px_rgba(0,0,0,0.45)]">
            {snapshot ? (
              <LayoutGroup>
                <Table snapshot={snapshot} />
              </LayoutGroup>
            ) : lobby ? (
              <Lobby lobby={lobby} />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-parchment-dim">
                {status === "reconnecting" ? (
                  <>
                    <p className="text-lg text-parchment">Can&apos;t reach the table server.</p>
                    <p className="max-w-md text-sm">
                      Still trying. If you&apos;re running Everyday MTG on your own computer, <code>npm run dev</code> starts
                      it alongside the site.
                    </p>
                  </>
                ) : status === "connecting" ? (
                  "Connecting to the table…"
                ) : (
                  "Setting up the table…"
                )}
              </div>
            )}
          </main>
          {snapshot && (
            <div className="hidden xl:block">
              <SidePanel snapshot={snapshot} />
            </div>
          )}
        </div>
      </div>
      <MomentOverlay />
      {snapshot && <GameOverOverlay snapshot={snapshot} onPlayAgain={() => setGameKey((k) => k + 1)} />}
    </MotionConfig>
  );
}

function Table({ snapshot }: { snapshot: GameSnapshot }) {
  const you = snapshot.players.find((p) => p.id === snapshot.you)!;
  const youIdx = snapshot.turnOrder.indexOf(you.id);
  const opponents = snapshot.turnOrder
    .slice(youIdx + 1)
    .concat(snapshot.turnOrder.slice(0, youIdx))
    .map((id) => snapshot.players.find((p) => p.id === id)!)
    .filter(Boolean);
  const many = opponents.length >= 3;
  const setUi = useTableUi((s) => s.set);

  return (
    <div className="flex h-full flex-col">
      {/* Opponents across the far side of the table. */}
      <section aria-label="Opponents" className={`grid shrink-0 gap-3 p-3 ${many ? "grid-cols-3" : opponents.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {opponents.map((p) => (
          <div key={p.id} className="flex min-w-0 flex-col gap-2">
            <PlayerPanel player={p} snapshot={snapshot} />
            <div className="max-h-[9.5rem] min-h-[4.5rem] overflow-y-auto px-1">
              <Battlefield cards={p.battlefield} size={many ? "sm" : "md"} mirrored />
            </div>
          </div>
        ))}
      </section>

      {/* The middle of the table: the stack, and the one thing the game needs from you. */}
      <section aria-label="Stack and actions" className="flex min-h-[9rem] flex-1 flex-col items-center justify-center gap-3 border-y border-felt-line/40 bg-black/10 py-2">
        <StackView snapshot={snapshot} />
        <DecisionBar onOpenArcade={() => setUi({ sideTab: "arcade" })} />
      </section>

      {/* Your side. */}
      <section aria-label="Your board" className="shrink-0 px-3 pt-3">
        <div className="max-h-[11rem] min-h-[6rem] overflow-y-auto">
          <Battlefield cards={you.battlefield} />
        </div>
        <div className="mt-2 flex items-end gap-4">
          <div className="w-[17rem] shrink-0 pb-3">
            <PlayerPanel player={you} snapshot={snapshot} you />
          </div>
          <div className="min-w-0 flex-1">
            <Hand cards={you.hand ?? []} />
          </div>
        </div>
      </section>
    </div>
  );
}

/** Flashes the tab title while the game is waiting on you in a background tab. */
function useTitleFlash(waitingOnYou: boolean) {
  useEffect(() => {
    const base = "Everyday MTG";
    if (!waitingOnYou) {
      document.title = base;
      return;
    }
    let on = false;
    const timer = setInterval(() => {
      if (!document.hidden) {
        document.title = "Your move · Everyday MTG";
        return;
      }
      on = !on;
      document.title = on ? "● Your move" : base;
    }, 900);
    return () => {
      clearInterval(timer);
      document.title = base;
    };
  }, [waitingOnYou]);
}
