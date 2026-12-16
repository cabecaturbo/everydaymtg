"use client";

import { Leaderboard } from "./Leaderboard";
import { ManaDash } from "./ManaDash";

/** Side-panel version: pauses itself the moment the table needs you. */
export function ManaDashPanel({ paused }: { paused: boolean }) {
  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3">
      <ManaDash paused={paused} />
      {paused && <p className="rounded-md bg-brass/15 p-2 text-sm text-brass">Paused. The table is waiting on you.</p>}
      <Leaderboard limit={8} />
    </div>
  );
}
