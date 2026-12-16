"use client";

import type { GameSnapshot, PlayerView } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { useGame } from "@/lib/game/store";
import { useInteraction } from "./interaction";
import { TableCard } from "./TableCard";

const RING: Record<PlayerView["color"], string> = {
  W: "bg-mana-W",
  U: "bg-mana-U",
  B: "bg-mana-B",
  R: "bg-mana-R",
  G: "bg-mana-G",
};

/** Life, labelled counts, commander damage and the command zone for one player. */
export function PlayerPanel({ player, snapshot, you = false }: { player: PlayerView; snapshot: GameSnapshot; you?: boolean }) {
  const { playerTargetable, clickPlayer, ui, decision } = useInteraction();
  const allPops = useGame((s) => s.pops);
  const pops = allPops.filter((p) => p.targetId === player.id);
  const clearPop = useGame((s) => s.clearPop);
  const active = snapshot.activePlayerId === player.id;
  const targetable = playerTargetable(player.id);
  const isDefender = decision?.kind === "declareAttackers" && (ui.defender ?? firstDefender(decision)) === player.id;
  const waiting = snapshot.waiting?.playerId === player.id ? snapshot.waiting.doing : null;
  const commanderDamage = Object.entries(player.commanderDamage).filter(([, n]) => n > 0);
  const allCards = snapshot.players.flatMap((p) => [...p.battlefield, ...p.command]);

  return (
    <motion.div
      layout
      className={`relative rounded-xl border p-2.5 transition-colors ${
        active ? (you ? "border-brass/70 bg-walnut/85" : "border-seafoam/70 bg-walnut/85") : "border-black/30 bg-walnut/70"
      } ${player.lost ? "opacity-45 grayscale" : ""}`}
    >
      <button
        type="button"
        disabled={!targetable}
        onClick={() => clickPlayer(player.id)}
        aria-label={`${you ? "You" : player.name}, ${player.life} life${targetable ? ", can be chosen" : ""}`}
        className={`flex w-full items-center gap-3 rounded-lg text-left ${targetable ? "cursor-pointer ring-2 ring-danger ring-offset-2 ring-offset-walnut" : ""} ${
          isDefender ? "shadow-brass" : ""
        }`}
      >
        <span className={`h-7 w-7 shrink-0 rounded-full ${RING[player.color]} shadow-inset`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg font-bold leading-tight display-condensed">
            {you ? "You" : player.name}
            {active && <span className={`ml-2 align-middle text-xs font-bold ${you ? "text-brass" : "text-seafoam"}`}>{you ? "your turn" : "their turn"}</span>}
          </span>
          {waiting ? (
            <span className="block truncate text-xs text-seafoam">{waiting}…</span>
          ) : player.lost ? (
            <span className="block text-xs text-parchment-faint">out of the game</span>
          ) : null}
        </span>
        <span className="relative font-display text-3xl font-extrabold tabular-nums leading-none display-condensed" aria-hidden>
          {player.life}
          <AnimatePresence>
            {pops.map((pop) => (
              <motion.span
                key={pop.id}
                initial={{ opacity: 0, y: 0 }}
                animate={{ opacity: 1, y: -26 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.55 }}
                onAnimationComplete={() => setTimeout(() => clearPop(pop.id), 600)}
                className={`absolute -top-1 right-0 text-xl ${pop.heal ? "text-[#9fe0b0]" : "text-danger"}`}
              >
                {pop.heal ? "+" : "−"}
                {pop.amount}
              </motion.span>
            ))}
          </AnimatePresence>
        </span>
      </button>

      {/* Commander thumbnail beside the counts keeps the panel short enough for four players. */}
      <div className="mt-2 flex items-center gap-2">
        {player.command.length > 0 && (
          <div className="flex shrink-0 gap-1" aria-label="Command zone">
            {player.command.map((c) => (
              <TableCard key={c.id} card={c} width="w-[2.3rem]" />
            ))}
          </div>
        )}
        <dl className="grid flex-1 grid-cols-4 gap-1 text-center">
          <Count label="Hand" value={player.handCount} />
          <Count label="Library" value={player.libraryCount} />
          <Count label="Graveyard" value={player.graveyard.length} />
          <Count label="Exile" value={player.exile.length} />
        </dl>
      </div>

      {(commanderDamage.length > 0 || player.commanderTax > 0) && (
        <p className="mt-1.5 text-xs text-parchment-dim">
          {player.commanderTax > 0 && <span className="mr-2">Commander tax {`{${player.commanderTax}}`}</span>}
          {commanderDamage.length > 0 && "Commander damage: "}
          {commanderDamage.map(([cardId, n]) => (
            <span key={cardId} className={n >= 15 ? "font-bold text-danger" : ""}>
              {allCards.find((c) => c.id === cardId)?.name ?? "commander"} {n}/21{" "}
            </span>
          ))}
        </p>
      )}
    </motion.div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-black/20 px-1 py-0.5">
      <dt className="text-[0.62rem] text-parchment-faint">{label}</dt>
      <dd className="text-sm font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function firstDefender(decision: NonNullable<ReturnType<typeof useInteraction>["decision"]>) {
  return decision.options.find((o) => o.playerId)?.playerId ?? null;
}
