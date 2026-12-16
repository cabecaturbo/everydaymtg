import { applyCommanders, detectCommanders } from "./commander";
import { checkLegality } from "./legality";
import { parseDecklist } from "./parse";
import { resolveDeck, type ResolveOptions } from "./resolve";
import type { ScryfallClient } from "./scryfall";
import { detectInput, MOXFIELD_HELP, parseArchidektJson } from "./sources";
import type { CommanderGuess, DeckFormat, LegalityReport, ParsedDeck, ResolvedDeck } from "./types";

export interface ImportOptions extends ResolveOptions {
  client: ScryfallClient;
  format?: DeckFormat;
  /** Fetches Archidekt deck JSON. In the browser this goes through the app's own API route (CORS). */
  fetchArchidekt?: (deckId: string) => Promise<unknown>;
}

export type ImportResult =
  | {
      ok: true;
      source: ParsedDeck["detectedFormat"];
      parsed: ParsedDeck;
      deck: ResolvedDeck;
      format: DeckFormat;
      commander: CommanderGuess;
      legality: LegalityReport;
    }
  | { ok: false; message: string };

/**
 * The whole import in one call: read the input (text or link), look every card
 * up, find the commander, and check the format. Never throws for bad input;
 * returns a plain message the UI can show instead.
 */
export async function importDeck(input: string, options: ImportOptions): Promise<ImportResult> {
  if (!input.trim()) return { ok: false, message: "Paste a decklist or a link to a deck." };

  const kind = detectInput(input);
  let parsed: ParsedDeck;
  if (kind.kind === "moxfield") return { ok: false, message: MOXFIELD_HELP };
  if (kind.kind === "unsupported-url") {
    return {
      ok: false,
      message: `Links from ${kind.host} can't be read yet. Export the deck as text on that site and paste it here.`,
    };
  }
  if (kind.kind === "archidekt") {
    if (!options.fetchArchidekt) return { ok: false, message: "Archidekt import isn't available here. Paste the list instead." };
    try {
      parsed = parseArchidektJson(await options.fetchArchidekt(kind.deckId));
    } catch {
      return {
        ok: false,
        message: "Couldn't read that Archidekt deck. Check that it's public, or export it as text and paste it here.",
      };
    }
  } else {
    parsed = parseDecklist(input);
  }

  if (parsed.lines.length === 0) {
    return { ok: false, message: "No cards found. Each line should look like \"1 Sol Ring\"." };
  }

  let deck: ResolvedDeck;
  try {
    deck = await resolveDeck(parsed, options.client, options);
  } catch {
    return { ok: false, message: "Couldn't reach Scryfall to look the cards up. Check your connection and try again." };
  }

  const format = options.format ?? parsed.formatHint ?? guessFormat(parsed);
  let commander: CommanderGuess = { commanders: [], confidence: "none", reason: "" };
  if (format === "commander") {
    commander = detectCommanders(deck);
    if (commander.commanders.length) deck = applyCommanders(deck, commander.commanders);
  }
  const legality = checkLegality(deck, format);

  return { ok: true, source: parsed.detectedFormat, parsed, deck, format, commander, legality };
}

function guessFormat(parsed: ParsedDeck): DeckFormat {
  const cards = parsed.lines.filter((l) => l.section !== "maybeboard");
  const total = cards.reduce((s, l) => s + l.quantity, 0);
  const hasCommanderMark = cards.some((l) => l.section === "commander" || l.markedCommander);
  const allSingles = cards.every((l) => l.quantity === 1 || /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/i.test(l.name));
  if (hasCommanderMark || (total >= 98 && total <= 101 && allSingles)) return "commander";
  return "modern";
}

/** Write a resolved deck back out as plain text, Arena style, for copying or saving. */
export function toDecklistText(deck: ResolvedDeck): string {
  const sections: Array<[string, string]> = [
    ["commander", "Commander"],
    ["companion", "Companion"],
    ["main", "Deck"],
    ["sideboard", "Sideboard"],
  ];
  const blocks: string[] = [];
  for (const [section, title] of sections) {
    const entries = deck.entries.filter((e) => e.section === section);
    if (!entries.length) continue;
    blocks.push(
      [title, ...entries.map((e) => `${e.quantity} ${e.card.name} (${e.card.set.toUpperCase()}) ${e.card.collectorNumber}`)].join("\n"),
    );
  }
  return blocks.join("\n\n");
}
