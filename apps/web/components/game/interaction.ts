"use client";

import type { Decision, GameSnapshot } from "@everyday/protocol";
import { useMemo } from "react";
import { create } from "zustand";
import { useGame } from "@/lib/game/store";

/** Local, per-browser UI state for multi-click decisions (attacks, blocks, picking cards). */
interface TableUiState {
  attackers: string[];
  defender: string | null;
  blocks: Record<string, string>;
  armedBlocker: string | null;
  picked: string[];
  sideTab: "log" | "music" | "arcade";
  reset: () => void;
  set: (patch: Partial<Omit<TableUiState, "set" | "reset">>) => void;
}

export const useTableUi = create<TableUiState>()((set) => ({
  attackers: [],
  defender: null,
  blocks: {},
  armedBlocker: null,
  picked: [],
  sideTab: "log",
  reset: () => set({ attackers: [], defender: null, blocks: {}, armedBlocker: null, picked: [] }),
  set: (patch) => set(patch),
}));

export type CardRole = "playable" | "target" | "attacker-option" | "attacking-selected" | "blocker-option" | "blocker-armed" | "attacker-to-block" | "pickable" | "picked" | null;

/** What clicking a card or a player means right now, worked out from the decision. */
export function useInteraction() {
  const decision = useGame((s) => s.decision);
  const snapshot = useGame((s) => s.snapshot);
  const answer = useGame((s) => s.answer);
  const ui = useTableUi();

  const sets = useMemo(() => buildSets(decision, snapshot), [decision, snapshot]);

  function cardRole(cardId: string): CardRole {
    if (!decision) return null;
    switch (decision.kind) {
      case "priority":
        return sets.options.has(cardId) ? "playable" : null;
      case "chooseTargets":
        return sets.options.has(cardId) ? "target" : null;
      case "declareAttackers":
        if (ui.attackers.includes(cardId)) return "attacking-selected";
        return sets.attackCandidates.has(cardId) ? "attacker-option" : null;
      case "declareBlockers":
        if (ui.armedBlocker === cardId) return "blocker-armed";
        if (sets.blockerOptions.has(cardId)) return "blocker-option";
        if (sets.attackersToBlock.has(cardId)) return "attacker-to-block";
        return null;
      case "chooseCards":
        if (ui.picked.includes(cardId)) return "picked";
        return sets.options.has(cardId) ? "pickable" : null;
      default:
        return null;
    }
  }

  function playerTargetable(playerId: string): boolean {
    if (!decision) return false;
    if (decision.kind === "chooseTargets") return sets.options.has(playerId);
    if (decision.kind === "declareAttackers") return sets.defenders.has(playerId);
    return false;
  }

  function clickCard(cardId: string) {
    if (!decision) return;
    const role = cardRole(cardId);
    if (decision.kind === "priority" && role === "playable") answer({ optionIds: [cardId] });
    else if (decision.kind === "chooseTargets" && role === "target") answer({ optionIds: [cardId] });
    else if (decision.kind === "declareAttackers" && (role === "attacker-option" || role === "attacking-selected")) {
      ui.set({ attackers: ui.attackers.includes(cardId) ? ui.attackers.filter((a) => a !== cardId) : [...ui.attackers, cardId] });
    } else if (decision.kind === "declareBlockers") {
      if (role === "blocker-option" || role === "blocker-armed") {
        if (ui.blocks[cardId]) {
          const next = { ...ui.blocks };
          delete next[cardId];
          ui.set({ blocks: next, armedBlocker: null });
        } else {
          ui.set({ armedBlocker: ui.armedBlocker === cardId ? null : cardId });
        }
      } else if (role === "attacker-to-block" && ui.armedBlocker) {
        ui.set({ blocks: { ...ui.blocks, [ui.armedBlocker]: cardId }, armedBlocker: null });
      }
    } else if (decision.kind === "chooseCards" && (role === "pickable" || role === "picked")) {
      const has = ui.picked.includes(cardId);
      if (has) ui.set({ picked: ui.picked.filter((p) => p !== cardId) });
      else if (ui.picked.length < decision.max) ui.set({ picked: [...ui.picked, cardId] });
    }
  }

  function clickPlayer(playerId: string) {
    if (!decision || !playerTargetable(playerId)) return;
    if (decision.kind === "chooseTargets") answer({ optionIds: [playerId] });
    if (decision.kind === "declareAttackers") ui.set({ defender: playerId });
  }

  return { decision, snapshot, sets, cardRole, clickCard, clickPlayer, playerTargetable, ui };
}

function buildSets(decision: Decision | null, snapshot: GameSnapshot | null) {
  const options = new Set<string>();
  const attackCandidates = new Set<string>();
  const defenders = new Set<string>();
  const blockerOptions = new Set<string>();
  const attackersToBlock = new Set<string>();
  if (decision) {
    for (const o of decision.options) {
      if (decision.kind === "declareAttackers") {
        if (o.cardId) attackCandidates.add(o.cardId);
        if (o.playerId) defenders.add(o.playerId);
      } else if (decision.kind === "declareBlockers") {
        if (o.detail === "attacker" && o.cardId) attackersToBlock.add(o.cardId);
        else if (o.cardId) blockerOptions.add(o.cardId);
      } else {
        options.add(o.cardId ?? o.playerId ?? o.id);
      }
    }
    for (const p of decision.playable ?? []) options.add(p);
  }
  void snapshot;
  return { options, attackCandidates, defenders, blockerOptions, attackersToBlock };
}
