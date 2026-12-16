"use client";

import { useCallback } from "react";
import { GameTable } from "@/components/game/GameTable";
import { MockTable } from "@/lib/game/mockTable";
import { useSettings } from "@/lib/settings";

export function DemoTable({ players }: { players: 2 | 3 | 4 }) {
  const playerName = useSettings((s) => s.playerName);
  const create = useCallback(() => new MockTable({ players, playerName }), [players, playerName]);
  return <GameTable createTransport={create} label="Practice table" />;
}
