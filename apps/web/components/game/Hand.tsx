"use client";

import type { CardView } from "@everyday/protocol";
import { motion } from "framer-motion";
import { useGame } from "@/lib/game/store";
import { CardFace } from "../ui/CardFace";
import { useInteraction } from "./interaction";

/**
 * Your hand as a fan along the bottom edge. Cards keep their slots while you
 * aim (no reflow under the cursor); a card lifts on hover before a click plays
 * it, and cards you can play right now glow brass.
 */
export function Hand({ cards }: { cards: CardView[] }) {
  const { cardRole, clickCard, decision } = useInteraction();
  const setPreview = useGame((s) => s.setPreview);
  const n = cards.length;
  const spread = Math.min(7, 40 / Math.max(1, n));

  return (
    <div className="relative flex h-[8.5rem] items-end justify-center" aria-label={`Your hand, ${n} cards`}>
      {cards.map((card, i) => {
        const role = cardRole(card.id);
        const playable = role === "playable" || role === "pickable" || role === "picked";
        const offset = i - (n - 1) / 2;
        return (
          <motion.button
            key={card.id}
            layoutId={card.id}
            type="button"
            aria-label={`${card.name}${role === "playable" ? ", can be played" : ""}${role === "picked" ? ", chosen" : ""}`}
            onClick={() => clickCard(card.id)}
            onMouseEnter={() => setPreview(card.id)}
            onMouseLeave={() => setPreview(null)}
            onFocus={() => setPreview(card.id)}
            onBlur={() => setPreview(null)}
            initial={{ opacity: 0, y: 60 }}
            animate={{
              opacity: 1,
              y: role === "picked" ? -30 : Math.abs(offset) * 2.2,
              rotate: offset * spread * 0.45,
            }}
            whileHover={{ y: -34, scale: 1.08, rotate: 0, zIndex: 20 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            style={{ marginLeft: i === 0 ? 0 : `-${Math.min(2.2, 0.15 * n)}rem`, zIndex: i }}
            className={`relative w-[6.2rem] origin-bottom rounded-card ${playable ? "cursor-pointer" : "cursor-default"} ${
              role === "playable" ? "animate-breathe" : role === "picked" ? "shadow-brass" : role === "pickable" ? "ring-2 ring-parchment/40" : ""
            } ${!role && decision?.kind === "priority" ? "brightness-[0.8]" : ""}`}
          >
            <CardFace
              name={card.name}
              imageUrl={card.imageUrl}
              manaCost={card.manaCost}
              typeLine={card.typeLine}
              oracleText={card.oracleText}
              power={card.power}
              toughness={card.toughness}
            />
          </motion.button>
        );
      })}
    </div>
  );
}
