"use client";

import type { GameSnapshot, Step } from "@everyday/protocol";

const RAIL: Array<{ label: string; steps: Step[] }> = [
  { label: "Untap", steps: ["untap"] },
  { label: "Upkeep", steps: ["upkeep"] },
  { label: "Draw", steps: ["draw"] },
  { label: "Main 1", steps: ["main1"] },
  { label: "Combat", steps: ["beginCombat", "declareAttackers", "declareBlockers", "combatDamage", "endCombat"] },
  { label: "Main 2", steps: ["main2"] },
  { label: "End", steps: ["end", "cleanup"] },
];

/** Where the turn is, at a glance. The current step is lit in the active player's colour. */
export function StepRail({ snapshot }: { snapshot: GameSnapshot }) {
  const yours = snapshot.activePlayerId === snapshot.you;
  const current = RAIL.findIndex((r) => r.steps.includes(snapshot.step));
  const active = snapshot.players.find((p) => p.id === snapshot.activePlayerId);
  return (
    <div className="flex items-center gap-3">
      <span className={`whitespace-nowrap text-sm font-bold ${yours ? "text-brass" : "text-seafoam"}`}>
        {yours ? "Your turn" : `${active?.name ?? "Their"}'s turn`}
      </span>
      <ol className="flex items-center gap-1" aria-label="Turn steps">
        {RAIL.map((r, i) => {
          const isCurrent = i === current;
          const done = i < current;
          return (
            <li
              key={r.label}
              aria-current={isCurrent ? "step" : undefined}
              className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                isCurrent
                  ? yours
                    ? "bg-brass font-bold text-walnut-deep"
                    : "bg-seafoam font-bold text-walnut-deep"
                  : done
                    ? "text-parchment-faint"
                    : "text-parchment-dim"
              }`}
            >
              {r.label}
            </li>
          );
        })}
      </ol>
      <span className="whitespace-nowrap text-xs text-parchment-faint">Round {snapshot.round}</span>
    </div>
  );
}
