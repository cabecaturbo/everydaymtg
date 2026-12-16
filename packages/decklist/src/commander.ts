import { nameKey } from "./normalize";
import type { CardData, CommanderGuess, ResolvedDeck, ResolvedEntry } from "./types";

/** True for cards that may lead a Commander deck on their own. */
export function canBeCommander(card: CardData): boolean {
  const type = card.typeLine.toLowerCase();
  const text = (card.oracleText ?? "").toLowerCase();
  if (text.includes("can be your commander")) return true;
  const frontType = (card.faces?.[0]?.typeLine ?? card.typeLine).toLowerCase();
  return frontType.includes("legendary") && frontType.includes("creature") && !type.includes("background");
}

/** True when two cards may share the command zone (Partner, Friends forever, Background, Doctor's companion). */
export function canPair(a: CardData, b: CardData): boolean {
  const kw = (c: CardData) => c.keywords.map((k) => k.toLowerCase());
  const text = (c: CardData) => (c.oracleText ?? "").toLowerCase();
  const isBackground = (c: CardData) => c.typeLine.toLowerCase().includes("background");
  const choosesBackground = (c: CardData) => text(c).includes("choose a background");
  const plainPartner = (c: CardData) => /(^|\n)partner(\s*\(|$|\n)/.test(text(c)) || kw(c).includes("partner");
  const partnerWith = (c: CardData, other: CardData) =>
    text(c).includes(`partner with ${other.name.toLowerCase()}`);

  if (partnerWith(a, b) && partnerWith(b, a)) return true;
  if (plainPartner(a) && plainPartner(b) && !text(a).includes("partner with") && !text(b).includes("partner with")) {
    return true;
  }
  if (kw(a).includes("friends forever") && kw(b).includes("friends forever")) return true;
  if ((choosesBackground(a) && isBackground(b)) || (choosesBackground(b) && isBackground(a))) return true;
  const doctorsCompanion = (c: CardData) => kw(c).includes("doctor's companion") || text(c).includes("doctor's companion");
  const isDoctor = (c: CardData) => c.typeLine.toLowerCase().includes("time lord doctor");
  if ((doctorsCompanion(a) && isDoctor(b)) || (doctorsCompanion(b) && isDoctor(a))) return true;
  return false;
}

/**
 * Work out who the commander is when the list doesn't say clearly.
 *
 * Order of evidence:
 * 1. The list marked it (a Commander section, *CMDR*, an Archidekt category, # !Commander).
 * 2. One or two possible commanders listed after the main deck (MTGO and Moxfield's MTGO export).
 * 3. The first card in a 100-card list (Moxgate and many others put the commander first).
 * 4. The only possible commander whose colours cover every other card.
 */
export function detectCommanders(deck: ResolvedDeck): CommanderGuess {
  const playable = deck.entries.filter((e) => e.section !== "maybeboard");

  const marked = playable.filter((e) => e.section === "commander" || e.line.markedCommander);
  if (marked.length > 0) {
    return {
      commanders: unique(marked.map((e) => e.card.name)),
      confidence: "certain",
      reason: "Your list marks it as the commander.",
    };
  }

  const main = playable.filter((e) => e.section === "main");
  const side = playable.filter((e) => e.section === "sideboard");
  const mainCount = count(main);
  const sideCount = count(side);

  if (side.length > 0 && sideCount <= 2 && mainCount + sideCount === 100 && side.every((e) => canBeCommander(e.card) || isBackground(e.card))) {
    if (side.length === 1 || canPair(side[0]!.card, side[1]!.card)) {
      return {
        commanders: side.map((e) => e.card.name),
        confidence: "likely",
        reason: "It's listed on its own after the other 99 cards.",
      };
    }
  }

  const first = playable[0];
  if (first && mainCount + sideCount === 100 && first.quantity === 1 && canBeCommander(first.card)) {
    const second = playable[1];
    if (second && second.quantity === 1 && canBeCommander(second.card) && canPair(first.card, second.card)) {
      return {
        commanders: [first.card.name, second.card.name],
        confidence: "likely",
        reason: "They're the first two cards in a 100-card list and can partner.",
      };
    }
    if (coversIdentity([first.card], playable)) {
      return {
        commanders: [first.card.name],
        confidence: "likely",
        reason: "It's the first card in a 100-card list.",
      };
    }
  }

  const candidates = playable.filter((e) => e.quantity === 1 && canBeCommander(e.card));
  const covering = candidates.filter((e) => coversIdentity([e.card], playable));
  if (covering.length === 1) {
    return {
      commanders: [covering[0]!.card.name],
      confidence: "guess",
      reason: "It's the only possible commander whose colours cover every card.",
    };
  }

  return {
    commanders: [],
    confidence: "none",
    reason: candidates.length ? "Several cards could be the commander. Pick one." : "No card in this list can be a commander.",
  };
}

/** Move the chosen commanders into the commander section (one copy each). */
export function applyCommanders(deck: ResolvedDeck, names: string[]): ResolvedDeck {
  const wanted = new Set(names.map(nameKey));
  const entries: ResolvedEntry[] = [];
  const placed = new Set<string>();
  for (const entry of deck.entries) {
    const key = nameKey(entry.card.name);
    if (wanted.has(key) && !placed.has(key) && entry.section !== "maybeboard") {
      placed.add(key);
      entries.push({ ...entry, quantity: 1, section: "commander" });
      if (entry.quantity > 1) entries.push({ ...entry, quantity: entry.quantity - 1 });
    } else if (entry.section === "commander" && !wanted.has(key)) {
      entries.push({ ...entry, section: "main" });
    } else {
      entries.push(entry);
    }
  }
  return { ...deck, entries };
}

function coversIdentity(commanders: CardData[], entries: ResolvedEntry[]): boolean {
  const allowed = new Set(commanders.flatMap((c) => c.colorIdentity));
  return entries.every((e) => e.card.colorIdentity.every((c) => allowed.has(c)));
}

function isBackground(card: CardData): boolean {
  return card.typeLine.toLowerCase().includes("background");
}

function count(entries: ResolvedEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
