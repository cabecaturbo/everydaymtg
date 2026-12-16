import { canBeCommander, canPair } from "./commander";
import { isBasicLandName, nameKey } from "./normalize";
import type { CardData, DeckFormat, LegalityProblem, LegalityReport, ResolvedDeck, ResolvedEntry } from "./types";

const FORMAT_LABEL: Record<DeckFormat, string> = {
  commander: "Commander",
  modern: "Modern",
  standard: "Standard",
};

/**
 * Check a resolved deck against a format. Problems are reported, never
 * enforced: friends can play house rules, the app just says what's off.
 */
export function checkLegality(deck: ResolvedDeck, format: DeckFormat): LegalityReport {
  const problems: LegalityProblem[] = [];
  const inPlay = deck.entries.filter((e) => e.section !== "maybeboard");
  const commanders = inPlay.filter((e) => e.section === "commander");
  const main = inPlay.filter((e) => e.section === "main" || e.section === "companion");
  const side = inPlay.filter((e) => e.section === "sideboard");
  const counts = {
    main: total(main),
    sideboard: total(side),
    commanders: total(commanders),
  };

  // Card-by-card format legality.
  const banned = new Set<string>();
  const notLegal = new Set<string>();
  for (const entry of inPlay) {
    const status = entry.card.legalities[format];
    if (status === "banned") banned.add(entry.card.name);
    else if (status && status !== "legal" && status !== "restricted") notLegal.add(entry.card.name);
  }
  if (banned.size) {
    problems.push({
      severity: "error",
      message: `${plural(banned.size, "card is", "cards are")} banned in ${FORMAT_LABEL[format]}.`,
      cardNames: [...banned],
    });
  }
  if (notLegal.size) {
    problems.push({
      severity: "error",
      message: `${plural(notLegal.size, "card isn't", "cards aren't")} legal in ${FORMAT_LABEL[format]}.`,
      cardNames: [...notLegal],
    });
  }

  if (format === "commander") {
    checkCommander(commanders, main, side, counts, problems);
  } else {
    checkConstructed(main, side, counts, problems);
  }

  return {
    format,
    legal: !problems.some((p) => p.severity === "error"),
    problems,
    counts,
  };
}

function checkCommander(
  commanders: ResolvedEntry[],
  main: ResolvedEntry[],
  side: ResolvedEntry[],
  counts: LegalityReport["counts"],
  problems: LegalityProblem[],
) {
  if (commanders.length === 0) {
    problems.push({ severity: "error", message: "Pick a commander." });
  } else if (commanders.length > 2) {
    problems.push({ severity: "error", message: "A deck can have at most two commanders." });
  } else {
    const nonCommanders = commanders.filter((c) => !canBeCommander(c.card) && !c.card.typeLine.toLowerCase().includes("background"));
    if (nonCommanders.length) {
      problems.push({
        severity: "error",
        message: "This card can't be a commander: it isn't a legendary creature.",
        cardNames: nonCommanders.map((c) => c.card.name),
      });
    }
    if (commanders.length === 2 && !canPair(commanders[0]!.card, commanders[1]!.card)) {
      problems.push({
        severity: "error",
        message: "These two commanders can't be played together (they need Partner, Friends forever or a Background).",
        cardNames: commanders.map((c) => c.card.name),
      });
    }
  }

  const deckSize = counts.main + counts.commanders;
  if (deckSize !== 100) {
    problems.push({
      severity: "error",
      message: `A Commander deck has exactly 100 cards, including the commander. This one has ${deckSize}.`,
    });
  }
  if (counts.sideboard > 0) {
    problems.push({
      severity: "warning",
      message: `Commander has no sideboard, so the ${counts.sideboard} sideboard ${counts.sideboard === 1 ? "card" : "cards"} won't be used.`,
      cardNames: side.map((e) => e.card.name),
    });
  }

  // Singleton.
  const copies = countCopies(main.concat(commanders));
  const tooMany = [...copies.values()].filter(({ card, quantity }) => quantity > copyLimit(card, 1));
  if (tooMany.length) {
    problems.push({
      severity: "error",
      message: "Commander allows one copy of each card, apart from basic lands.",
      cardNames: tooMany.map((t) => t.card.name),
    });
  }

  // Colour identity.
  if (commanders.length) {
    const allowed = new Set(commanders.flatMap((c) => c.card.colorIdentity));
    const outside = main.filter((e) => e.card.colorIdentity.some((c) => !allowed.has(c)));
    if (outside.length) {
      const colours = [...allowed].join("") || "colourless";
      problems.push({
        severity: "error",
        message: `${plural(outside.length, "card is", "cards are")} outside your commander's colours (${colours}).`,
        cardNames: unique(outside.map((e) => e.card.name)),
      });
    }
  }
}

function checkConstructed(
  main: ResolvedEntry[],
  side: ResolvedEntry[],
  counts: LegalityReport["counts"],
  problems: LegalityProblem[],
) {
  if (counts.main < 60) {
    problems.push({ severity: "error", message: `The main deck needs at least 60 cards. This one has ${counts.main}.` });
  }
  if (counts.sideboard > 15) {
    problems.push({ severity: "error", message: `The sideboard can have up to 15 cards. This one has ${counts.sideboard}.` });
  }
  const copies = countCopies(main.concat(side));
  const tooMany = [...copies.values()].filter(({ card, quantity }) => quantity > copyLimit(card, 4));
  if (tooMany.length) {
    problems.push({
      severity: "error",
      message: "A deck can have at most four copies of a card, counting the sideboard, apart from basic lands.",
      cardNames: tooMany.map((t) => t.card.name),
    });
  }
}

/** How many copies of a card a deck may hold. */
export function copyLimit(card: CardData, normal: number): number {
  if (isBasicLandName(card.name) || /basic land/i.test(card.typeLine)) return Infinity;
  const text = card.oracleText ?? "";
  if (/a deck can have any number of cards named/i.test(text)) return Infinity;
  const upTo = /a deck can have up to (\w+) cards named/i.exec(text);
  if (upTo) {
    const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    const n = words[upTo[1]!.toLowerCase()] ?? Number(upTo[1]);
    if (Number.isFinite(n)) return n;
  }
  return normal;
}

function countCopies(entries: ResolvedEntry[]): Map<string, { card: CardData; quantity: number }> {
  const map = new Map<string, { card: CardData; quantity: number }>();
  for (const e of entries) {
    const key = e.card.oracleId ?? nameKey(e.card.name);
    const slot = map.get(key);
    if (slot) slot.quantity += e.quantity;
    else map.set(key, { card: e.card, quantity: e.quantity });
  }
  return map;
}

function total(entries: ResolvedEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
