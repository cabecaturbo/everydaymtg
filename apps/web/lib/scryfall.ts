"use client";

import { ScryfallClient, type CardCache, type CardData } from "@everyday/decklist";

/**
 * Card look-ups are cached in the browser for a week. Scryfall asks for at
 * least 24 hours of caching, and card text rarely changes.
 */
const STORAGE_KEY = "everyday-mtg-cards-v1";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 4000;

class LocalCardCache implements CardCache {
  private map = new Map<string, { card: CardData; at: number }>();
  private dirty = false;

  constructor() {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const entries = JSON.parse(raw) as Array<[string, { card: CardData; at: number }]>;
      const now = Date.now();
      for (const [k, v] of entries) if (now - v.at < MAX_AGE_MS) this.map.set(k, v);
    } catch {
      // A corrupt cache is simply ignored.
    }
  }

  get(key: string) {
    return this.map.get(key)?.card;
  }

  set(key: string, card: CardData) {
    this.map.set(key, { card, at: Date.now() });
    if (!this.dirty) {
      this.dirty = true;
      setTimeout(() => this.flush(), 500);
    }
  }

  private flush() {
    this.dirty = false;
    try {
      const entries = [...this.map.entries()].slice(-MAX_ENTRIES);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Storage full: keep the in-memory cache only.
    }
  }
}

let client: ScryfallClient | null = null;
let cache: LocalCardCache | null = null;

export function scryfall() {
  client ??= new ScryfallClient({ minIntervalMs: 100 });
  return client;
}

export function cardCache() {
  cache ??= new LocalCardCache();
  return cache;
}
