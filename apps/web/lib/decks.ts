"use client";

import type { CardData, DeckFormat, DeckSection, LegalityReport } from "@everyday/decklist";
import type { DeckSubmission } from "@everyday/protocol";
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export interface SavedDeckCard {
  quantity: number;
  section: DeckSection;
  card: CardData;
}

export interface SavedDeck {
  id: string;
  name: string;
  format: DeckFormat;
  commanders: string[];
  cards: SavedDeckCard[];
  legal: boolean;
  problems: LegalityReport["problems"];
  source: string;
  createdAt: number;
  updatedAt: number;
}

const KEY = "everyday-mtg-decks-v1";
const NO_DECKS: SavedDeck[] = [];
let decks: SavedDeck[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    decks = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as SavedDeck[];
  } catch {
    decks = [];
  }
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(decks));
  } catch {
    // Storage full: decks stay for this session.
  }
  for (const l of listeners) l();
}

export function saveDeck(deck: Omit<SavedDeck, "id" | "createdAt" | "updatedAt"> & { id?: string }): SavedDeck {
  load();
  const now = Date.now();
  const existing = deck.id ? decks.find((d) => d.id === deck.id) : undefined;
  const saved: SavedDeck = {
    ...deck,
    id: existing?.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  decks = [saved, ...decks.filter((d) => d.id !== saved.id)];
  persist();
  void syncToSupabase(saved);
  return saved;
}

export function deleteDeck(id: string) {
  load();
  decks = decks.filter((d) => d.id !== id);
  persist();
  const sb = supabase();
  if (sb) void sb.from("decks").delete().eq("id", id);
}

export function useDecks(): SavedDeck[] {
  return useSyncExternalStore(
    (cb) => {
      load();
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      load();
      return decks;
    },
    () => NO_DECKS,
  );
}

/** Best effort: when signed in to Supabase, keep a copy of each deck in the decks table. */
async function syncToSupabase(deck: SavedDeck) {
  const sb = supabase();
  if (!sb) return;
  const { data } = await sb.auth.getUser();
  if (!data.user) return;
  await sb.from("decks").upsert({
    id: deck.id,
    owner_id: data.user.id,
    name: deck.name,
    format: deck.format,
    commanders: deck.commanders,
    cards: deck.cards.map((c) => ({ quantity: c.quantity, section: c.section, scryfall_id: c.card.id, name: c.card.name })),
    updated_at: new Date(deck.updatedAt).toISOString(),
  });
}

export function deckCardCount(deck: SavedDeck, sections: DeckSection[] = ["commander", "main"]): number {
  return deck.cards.filter((c) => sections.includes(c.section)).reduce((s, c) => s + c.quantity, 0);
}

const SUBMITTED_SECTION: Record<DeckSection, DeckSubmission["cards"][number]["section"] | null> = {
  commander: "commander",
  main: "main",
  sideboard: "sideboard",
  companion: "sideboard",
  maybeboard: null,
};

/** What the table server receives on join. Maybeboard is left at home; a companion counts as sideboard. */
export function toSubmission(deck: SavedDeck): DeckSubmission {
  return {
    name: deck.name,
    format: deck.format,
    commanders: deck.commanders,
    cards: deck.cards.flatMap((c) => {
      const section = SUBMITTED_SECTION[c.section];
      return section
        ? [{ quantity: c.quantity, name: c.card.name, section, set: c.card.set, collectorNumber: c.card.collectorNumber }]
        : [];
    }),
  };
}
