"use client";

import type { CardView, GameSnapshot } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useGame } from "@/lib/game/store";
import { ManaDashPanel } from "../minigame/ManaDashPanel";
import { MusicPanel } from "../music/MusicPanel";
import { CardFace } from "../ui/CardFace";
import { useTableUi } from "./interaction";

/**
 * The right-hand column: a fixed slot for the card you're pointing at (so a
 * preview never covers the board), then the log, music and Mana Dash.
 */
export function SidePanel({ snapshot }: { snapshot: GameSnapshot }) {
  const previewId = useGame((s) => s.previewCardId);
  const decision = useGame((s) => s.decision);
  const tab = useTableUi((s) => s.sideTab);
  const setUi = useTableUi((s) => s.set);
  const preview = previewId ? findCard(snapshot, previewId) : null;
  // While choosing targets the preview stays put, so it never hides what you're aiming at.
  const showPreview = preview && decision?.kind !== "chooseTargets";

  return (
    <aside className="flex h-full w-[21rem] shrink-0 flex-col gap-3 overflow-hidden" aria-label="Table side panel">
      <AnimatePresence initial={false}>
        {showPreview && (
          <motion.div
            key="preview"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.15 }}
            className="shrink-0"
          >
            <div className="mx-auto w-[15rem]">
              <CardFace
                name={preview.name}
                imageUrl={preview.imageUrl}
                manaCost={preview.manaCost}
                typeLine={preview.typeLine}
                oracleText={preview.oracleText}
                power={preview.power}
                toughness={preview.toughness}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div role="tablist" aria-label="Side panel" className="flex shrink-0 gap-1 rounded-lg bg-walnut-deep p-1">
        {(
          [
            ["log", "Log"],
            ["music", "Music"],
            ["arcade", "Mana Dash"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setUi({ sideTab: id })}
            className={`flex-1 rounded-md px-2 py-1.5 text-sm transition-colors ${
              tab === id ? "bg-parchment text-walnut-deep" : "text-parchment-dim hover:text-parchment"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-walnut-deep/70">
        {tab === "log" && <LogAndChat snapshot={snapshot} />}
        {/* Music stays mounted so it keeps playing when you switch tabs. */}
        <div className={tab === "music" ? "h-full" : "hidden"}>
          <MusicPanel />
        </div>
        {tab === "arcade" && <ManaDashPanel paused={Boolean(decision)} />}
      </div>
    </aside>
  );
}

function LogAndChat({ snapshot }: { snapshot: GameSnapshot }) {
  const log = useGame((s) => s.log);
  const chat = useGame((s) => s.chat);
  const sendChat = useGame((s) => s.sendChat);
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const items = [
    ...log.map((l) => ({ id: l.id, at: l.at, text: l.text, kind: l.kind as string, actor: l.actorId, chat: false, repeat: l.repeat })),
    ...chat.map((c) => ({ id: c.id, at: c.at, text: c.text, kind: "chat", actor: c.playerId, chat: true, repeat: 1 })),
  ].sort((a, b) => a.at - b.at);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [items.length]);

  const nameOf = (id?: string) => snapshot.players.find((p) => p.id === id)?.name ?? "";

  return (
    <div className="flex h-full flex-col">
      <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3 text-sm" aria-label="Game log" aria-live="polite">
        {items.map((item) => (
          <li
            key={item.id}
            className={
              item.kind === "turnStart"
                ? "pt-2 font-display text-base font-bold text-parchment display-condensed"
                : item.chat
                  ? "rounded-md bg-felt/60 px-2 py-1"
                  : item.kind === "gameOver" || item.kind === "playerLost"
                    ? "font-bold text-brass"
                    : "text-parchment-dim"
            }
          >
            {item.chat && <span className="mr-1 font-bold text-parchment">{item.actor === snapshot.you ? "You" : nameOf(item.actor)}:</span>}
            {item.text}
            {item.repeat > 1 && <span className="ml-1 text-parchment-faint">×{item.repeat}</span>}
          </li>
        ))}
        <div ref={bottom} />
      </ol>
      <form
        className="flex gap-2 border-t border-black/30 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) sendChat(text.trim());
          setText("");
        }}
      >
        <label className="sr-only" htmlFor="chat">
          Message the table
        </label>
        <input id="chat" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the table" className="field py-1.5 text-sm" />
        <button className="btn-quiet py-1.5" type="submit">
          Send
        </button>
      </form>
    </div>
  );
}

function findCard(snapshot: GameSnapshot, id: string): CardView | null {
  for (const p of snapshot.players) {
    for (const zone of [p.hand ?? [], p.battlefield, p.command, p.graveyard, p.exile]) {
      const hit = zone.find((c) => c.id === id);
      if (hit) return hit;
    }
  }
  return snapshot.stack.find((s) => s.source.id === id)?.source ?? null;
}
