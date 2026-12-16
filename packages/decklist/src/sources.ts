import { cleanName } from "./normalize";
import type { DeckFormat, DeckSection, ParsedDeck, ParsedLine } from "./types";

export type InputKind =
  | { kind: "text" }
  | { kind: "archidekt"; deckId: string }
  | { kind: "moxfield"; deckId: string }
  | { kind: "unsupported-url"; host: string };

/** Decide what the player pasted: a decklist, or a link to a deck site. */
export function detectInput(input: string): InputKind {
  const trimmed = input.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed) && !/^(www\.)?(archidekt|moxfield)\.com\//i.test(trimmed)) {
    return { kind: "text" };
  }
  const url = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "text" };
  }
  const host = parsed.hostname.replace(/^www\./, "");
  if (host === "archidekt.com") {
    const id = /\/(?:api\/)?decks\/(\d+)/.exec(parsed.pathname)?.[1];
    if (id) return { kind: "archidekt", deckId: id };
  }
  if (host === "moxfield.com") {
    const id = /\/decks\/([A-Za-z0-9_-]+)/.exec(parsed.pathname)?.[1];
    if (id) return { kind: "moxfield", deckId: id };
  }
  return { kind: "unsupported-url", host };
}

/** Shown when someone pastes a Moxfield link: Moxfield blocks other sites from reading decks. */
export const MOXFIELD_HELP =
  "Moxfield doesn't let other sites read its decks. On your Moxfield deck, choose More, then Export, then Copy Plain Text, and paste it here.";

export function archidektApiUrl(deckId: string): string {
  return `https://archidekt.com/api/decks/${deckId}/`;
}

/**
 * Archidekt's deck JSON (public but undocumented, so read defensively).
 * Shape: { name, cards: [{ quantity, categories: ["Commander"], card: { uid, collectorNumber,
 * edition: { editioncode }, oracleCard: { name } } }], categories: [{ name, includedInDeck }] }
 */
export function parseArchidektJson(json: unknown): ParsedDeck {
  const deck = (json ?? {}) as {
    name?: string;
    cards?: Array<{
      quantity?: number;
      categories?: string[] | null;
      card?: {
        uid?: string;
        collectorNumber?: string;
        edition?: { editioncode?: string };
        oracleCard?: { name?: string };
        name?: string;
      };
    }>;
    categories?: Array<{ name?: string; includedInDeck?: boolean }>;
  };

  const excluded = new Set(
    (deck.categories ?? [])
      .filter((c) => c && c.includedInDeck === false && c.name)
      .map((c) => c.name!.toLowerCase()),
  );

  const lines: ParsedLine[] = [];
  const issues: ParsedDeck["issues"] = [];
  (deck.cards ?? []).forEach((entry, i) => {
    const name = cleanName(entry.card?.oracleCard?.name ?? entry.card?.name ?? "");
    const quantity = entry.quantity ?? 1;
    if (!name) {
      issues.push({ lineNumber: i + 1, raw: JSON.stringify(entry).slice(0, 120), message: "A card in this deck has no name." });
      return;
    }
    const categories = (entry.categories ?? []).filter(Boolean);
    const lower = categories.map((c) => c.toLowerCase());
    let section: DeckSection = "main";
    if (lower.some((c) => c === "commander" || c === "commanders")) section = "commander";
    else if (lower.includes("companion")) section = "companion";
    else if (lower.includes("sideboard")) section = "sideboard";
    else if (lower.includes("maybeboard") || lower.some((c) => excluded.has(c))) section = "maybeboard";
    lines.push({
      quantity,
      name,
      scryfallId: entry.card?.uid || undefined,
      set: entry.card?.edition?.editioncode?.toLowerCase() || undefined,
      collectorNumber: entry.card?.collectorNumber || undefined,
      section,
      tags: categories.length ? categories : undefined,
      markedCommander: section === "commander" || undefined,
      lineNumber: i + 1,
      raw: `${quantity} ${name}`,
    });
  });

  const formatHint: DeckFormat | undefined = lines.some((l) => l.section === "commander") ? "commander" : undefined;
  return { name: deck.name, formatHint, lines, issues, detectedFormat: "archidekt" };
}
