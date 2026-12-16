"use client";

import { useState } from "react";
import { thisWeek, useScores } from "@/lib/scores";

export function Leaderboard({ limit = 10 }: { limit?: number }) {
  const scores = useScores();
  const [range, setRange] = useState<"week" | "all">("week");
  const rows = (range === "week" ? thisWeek(scores) : scores).slice(0, limit);

  return (
    <section aria-labelledby="leaderboard-heading" className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 id="leaderboard-heading" className="font-pixel text-sm text-parchment">
          High scores
        </h2>
        <div role="tablist" aria-label="Score range" className="flex gap-1 text-xs">
          {(
            [
              ["week", "This week"],
              ["all", "All time"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={range === id}
              onClick={() => setRange(id)}
              className={`rounded px-2 py-0.5 ${range === id ? "bg-parchment/90 text-walnut-deep" : "text-parchment-dim hover:text-parchment"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-parchment-faint">No runs yet. Your first one sets the bar.</p>
      ) : (
        <ol className="space-y-0.5 font-pixel text-xs">
          {rows.map((row, i) => (
            <li key={row.id} className={`flex items-center gap-3 rounded px-2 py-1 ${i === 0 ? "bg-brass/15 text-brass" : "text-parchment-dim"}`}>
              <span className="w-5 text-right tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              <span className="tabular-nums">{row.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
