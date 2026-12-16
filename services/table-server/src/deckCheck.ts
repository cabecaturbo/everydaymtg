import type { DeckSubmission, Format } from "@everyday/protocol";

/**
 * A quick sanity check on a deck as it arrives, so obvious mistakes show up
 * in the lobby rather than at the first shuffle. Counts only: banned lists,
 * colour identity and the rest are checked again by the rules engine, which
 * knows every card. (The browser already ran the full check on import, but a
 * server never trusts the browser.)
 */
const BASICS = new Set([
  "plains", "island", "swamp", "mountain", "forest", "wastes",
  "snow-covered plains", "snow-covered island", "snow-covered swamp", "snow-covered mountain", "snow-covered forest", "snow-covered wastes",
]);

/** Cards whose own text allows more copies than the usual limit. */
const ANY_NUMBER = new Set([
  "relentless rats", "rat colony", "persistent petitioners", "shadowborn apostle", "dragon's approach",
  "slime against humanity", "hare apparent", "templar knight", "cid, timeless artificer", "tempest hawk",
]);
const UP_TO: Record<string, number> = { "seven dwarves": 7, "nazgûl": 9, "nazgul": 9 };

export function checkDeck(format: Format, deck: DeckSubmission | undefined): string[] {
  if (!deck) return ["Choose a deck to play."];
  if (deck.format !== format) return [`That's a ${label(deck.format)} deck, and this table is playing ${label(format)}.`];

  const problems: string[] = [];
  const count = (section: string) => deck.cards.filter((c) => c.section === section).reduce((n, c) => n + c.quantity, 0);
  const copies = new Map<string, { name: string; n: number }>();
  for (const card of deck.cards) {
    if (card.section === "sideboard" && format === "commander") continue;
    const key = card.name.toLowerCase();
    const entry = copies.get(key) ?? { name: card.name, n: 0 };
    entry.n += card.quantity;
    copies.set(key, entry);
  }

  if (format === "commander") {
    const commanders = count("commander");
    if (commanders === 0) problems.push("No commander is set.");
    if (commanders > 2) problems.push(`${commanders} commanders is too many; a deck can have one, or two with Partner.`);
    const total = commanders + count("main");
    if (total !== 100) problems.push(`The deck has ${total} cards; Commander needs exactly 100, commander included.`);
    for (const { name, n } of copies.values()) {
      if (n > 1 && !allowedCopies(name, 1, n)) problems.push(`${n} copies of ${name}; Commander allows one of each card.`);
    }
  } else {
    const main = count("main");
    const side = count("sideboard");
    if (main < 60) problems.push(`The main deck has ${main} cards; ${label(format)} needs at least 60.`);
    if (side > 15) problems.push(`The sideboard has ${side} cards; the most allowed is 15.`);
    for (const { name, n } of copies.values()) {
      if (n > 4 && !allowedCopies(name, 4, n)) problems.push(`${n} copies of ${name}; the most allowed is 4.`);
    }
  }
  return problems;
}

function allowedCopies(name: string, normal: number, n: number) {
  const key = name.toLowerCase();
  if (BASICS.has(key) || ANY_NUMBER.has(key)) return true;
  const upTo = UP_TO[key];
  return upTo !== undefined ? n <= upTo : n <= normal;
}

function label(format: Format) {
  return format === "commander" ? "Commander" : format === "modern" ? "Modern" : "Standard";
}
