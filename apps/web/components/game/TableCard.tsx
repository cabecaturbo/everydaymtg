"use client";

import type { CardView } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { useGame } from "@/lib/game/store";
import { CardFace } from "../ui/CardFace";
import { useInteraction, type CardRole } from "./interaction";

const ROLE_RING: Record<Exclude<CardRole, null>, string> = {
  playable: "animate-breathe",
  target: "ring-2 ring-danger ring-offset-2 ring-offset-felt",
  "attacker-option": "ring-2 ring-brass/60 ring-offset-2 ring-offset-felt",
  "attacking-selected": "shadow-brass",
  "blocker-option": "ring-2 ring-seafoam/70 ring-offset-2 ring-offset-felt",
  "blocker-armed": "shadow-brass",
  "attacker-to-block": "ring-2 ring-danger ring-offset-2 ring-offset-felt",
  pickable: "ring-2 ring-parchment/40 ring-offset-2 ring-offset-felt",
  picked: "shadow-brass",
};

const ROLE_LABEL: Partial<Record<Exclude<CardRole, null>, string>> = {
  playable: "can be played",
  target: "can be targeted",
  "attacker-option": "can attack",
  "attacking-selected": "attacking",
  "blocker-option": "can block",
  "blocker-armed": "chosen to block",
  "attacker-to-block": "attacking you",
  pickable: "can be chosen",
  picked: "chosen",
};

/** One card on the table: taps by turning, glows when it can be used, shows damage as it lands. */
export function TableCard({
  card,
  width = "w-[4.6rem]",
  stackCount,
  blockingName,
}: {
  card: CardView;
  width?: string;
  stackCount?: number;
  blockingName?: string;
}) {
  const { cardRole, clickCard } = useInteraction();
  const setPreview = useGame((s) => s.setPreview);
  const allPops = useGame((s) => s.pops);
  const pops = allPops.filter((p) => p.targetId === card.id);
  const clearPop = useGame((s) => s.clearPop);
  const role = cardRole(card.id);
  const interactive = role !== null;

  const label = [card.name, card.tapped ? "tapped" : null, card.attacking ? "attacking" : null, role ? ROLE_LABEL[role] : null]
    .filter(Boolean)
    .join(", ");

  return (
    <motion.div
      layout
      layoutId={card.id}
      initial={{ opacity: 0, y: -12, scale: 0.9 }}
      animate={{
        opacity: 1,
        y: card.attacking ? -14 : 0,
        scale: 1,
        rotate: card.tapped ? 90 : 0,
      }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className={`relative shrink-0 ${width} ${card.tapped ? "mx-3" : ""}`}
    >
      <button
        type="button"
        aria-label={label}
        disabled={!interactive}
        onClick={() => clickCard(card.id)}
        onMouseEnter={() => setPreview(card.id)}
        onMouseLeave={() => setPreview(null)}
        onFocus={() => setPreview(card.id)}
        onBlur={() => setPreview(null)}
        className={`block w-full rounded-card transition-shadow ${interactive ? "cursor-pointer" : "cursor-default"} ${role ? ROLE_RING[role] : ""} ${
          card.summoningSick && card.typeLine.includes("Creature") ? "saturate-[0.65]" : ""
        }`}
      >
        <CardFace
          name={card.name}
          imageUrl={card.imageUrl}
          manaCost={card.manaCost}
          typeLine={card.typeLine}
          oracleText={card.oracleText}
          power={card.power}
          toughness={card.toughness}
          compact
        />
      </button>

      {card.power !== undefined && card.toughness !== undefined && (
        <span className="pointer-events-none absolute -bottom-1.5 -right-1.5 rounded-md bg-walnut-deep px-1.5 py-0.5 text-xs font-bold tabular-nums text-parchment shadow-card">
          {card.power}/{card.toughness}
        </span>
      )}
      {stackCount && stackCount > 1 && (
        <span className="pointer-events-none absolute -left-1.5 -top-1.5 rounded-full bg-parchment px-1.5 text-xs font-bold text-walnut-deep shadow-card">
          ×{stackCount}
        </span>
      )}
      {card.isCommander && (
        <span className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-brass px-1.5 text-[0.6rem] font-bold text-walnut-deep">
          Commander
        </span>
      )}
      {blockingName && (
        <span className="pointer-events-none absolute -top-5 left-0 right-0 truncate text-center text-[0.65rem] font-bold text-seafoam">
          blocks {blockingName}
        </span>
      )}
      <AnimatePresence>
        {pops.map((pop) => (
          <motion.span
            key={pop.id}
            initial={{ opacity: 0, y: 0, scale: 0.6 }}
            animate={{ opacity: 1, y: -28, scale: 1.15 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            onAnimationComplete={() => setTimeout(() => clearPop(pop.id), 500)}
            className={`pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 font-display text-2xl font-extrabold drop-shadow ${
              pop.heal ? "text-[#9fe0b0]" : "text-danger"
            }`}
          >
            {pop.heal ? "+" : "−"}
            {pop.amount}
          </motion.span>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}

/** A battlefield: creatures and other permanents in rows, lands stacked by name. */
export function Battlefield({ cards, size = "md", mirrored = false }: { cards: CardView[]; size?: "sm" | "md"; mirrored?: boolean }) {
  const width = size === "sm" ? "w-[3.6rem]" : "w-[4.8rem]";
  const nameById = new Map(cards.map((c) => [c.id, c.name]));
  const isLand = (c: CardView) => /\bLand\b/.test(c.typeLine) && !/Creature/.test(c.typeLine);
  const creatures = cards.filter((c) => c.typeLine.includes("Creature"));
  const others = cards.filter((c) => !c.typeLine.includes("Creature") && !isLand(c));
  const lands = cards.filter(isLand);
  const landStacks = stackLands(lands);

  const rows = [
    <div key="creatures" className="flex min-h-[1px] flex-wrap items-end gap-2">
      {creatures.map((c) => (
        <TableCard key={c.id} card={c} width={width} blockingName={c.blocking ? nameById.get(c.blocking) ?? "an attacker" : undefined} />
      ))}
    </div>,
    <div key="support" className="flex flex-wrap items-end gap-2">
      {others.map((c) => (
        <TableCard key={c.id} card={c} width={width} />
      ))}
      {landStacks.map((stack) => (
        <TableCard key={stack.cards[0]!.id} card={stack.cards[0]!} width={width} stackCount={stack.cards.length} />
      ))}
    </div>,
  ];
  return <div className="flex flex-col gap-3">{mirrored ? rows.reverse() : rows}</div>;
}

function stackLands(lands: CardView[]) {
  const map = new Map<string, CardView[]>();
  for (const land of lands) {
    const key = `${land.name}|${land.tapped ? "t" : "u"}`;
    map.set(key, [...(map.get(key) ?? []), land]);
  }
  return [...map.values()].map((cards) => ({ cards })).sort((a, b) => Number(a.cards[0]!.tapped) - Number(b.cards[0]!.tapped));
}
