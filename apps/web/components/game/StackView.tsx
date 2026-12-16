"use client";

import type { GameSnapshot } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { CardFace } from "../ui/CardFace";

/** The stack, shown in the middle of the table only while something is on it. Newest on top. */
export function StackView({ snapshot }: { snapshot: GameSnapshot }) {
  const nameOf = (id: string) => {
    const player = snapshot.players.find((p) => p.id === id);
    if (player) return player.id === snapshot.you ? "you" : player.name;
    const card = snapshot.players.flatMap((p) => p.battlefield).find((c) => c.id === id);
    if (card) return card.name;
    return snapshot.stack.find((s) => s.id === id)?.source.name ?? "a target";
  };
  return (
    <div className="pointer-events-none flex items-end justify-center gap-3" aria-live="polite">
      <AnimatePresence>
        {snapshot.stack.map((item, i) => {
          const controller = snapshot.players.find((p) => p.id === item.controllerId);
          const yours = item.controllerId === snapshot.you;
          return (
            <motion.figure
              key={item.id}
              layoutId={item.source.id}
              initial={{ opacity: 0, scale: 0.7, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: -i * 6 }}
              exit={{ opacity: 0, scale: 0.8, y: -20 }}
              transition={{ type: "spring", stiffness: 300, damping: 26 }}
              className="flex w-[8.5rem] flex-col items-center"
            >
              <CardFace
                name={item.source.name}
                imageUrl={item.source.imageUrl}
                manaCost={item.source.manaCost}
                typeLine={item.source.typeLine}
                oracleText={item.source.oracleText}
                className={yours ? "ring-2 ring-brass" : "ring-2 ring-seafoam"}
              />
              <figcaption className="mt-1.5 rounded-md bg-walnut-deep/90 px-2 py-1 text-center text-xs leading-snug">
                <span className={yours ? "text-brass" : "text-seafoam"}>{yours ? "You" : controller?.name}</span> cast {item.source.name}
                {item.targets.length > 0 && <span className="text-parchment-dim"> → {item.targets.map((t) => nameOf(t.id)).join(", ")}</span>}
              </figcaption>
            </motion.figure>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
