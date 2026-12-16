import { frontFace, nameKey } from "./normalize";
import { ScryfallClient, toCardData, type CardCache, type Identifier, type RawCard } from "./scryfall";
import type { CardData, ParsedDeck, ParsedLine, ResolvedDeck, ResolvedEntry, UnresolvedEntry } from "./types";

export interface ResolveOptions {
  cache?: CardCache;
  /** Look up maybeboard cards too. Off by default: they aren't played. */
  includeMaybeboard?: boolean;
  /** Cap on fuzzy look-ups for misspelled names, to stay polite to Scryfall. */
  maxFuzzyLookups?: number;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Look every parsed line up on Scryfall.
 *
 * 1. Exact printing (Scryfall id, or set + collector number), else name (+ set).
 * 2. Printings that don't exist fall back to the newest printing of the name.
 * 3. Split and double-faced cards are retried by their front face.
 * 4. Remaining misses go to Scryfall's fuzzy search. Close matches (a typo or
 *    two) are fixed automatically and flagged; the rest are returned with
 *    suggestions so the player can pick.
 */
export async function resolveDeck(
  parsed: ParsedDeck,
  client: ScryfallClient,
  options: ResolveOptions = {},
): Promise<ResolvedDeck> {
  const cache = options.cache;
  const wanted = parsed.lines.filter((l) => options.includeMaybeboard || l.section !== "maybeboard");
  const resolvedByLine = new Map<ParsedLine, { card: CardData; printingFallback?: boolean; correctedFrom?: string }>();
  const progressTotal = wanted.length;
  const report = () => options.onProgress?.(resolvedByLine.size, progressTotal);

  // --- Pass 1: cache, then exact identifiers --------------------------------
  const pending: ParsedLine[] = [];
  for (const line of wanted) {
    const cached = cache?.get(cacheKey(identifierFor(line)));
    if (cached) resolvedByLine.set(line, { card: cached });
    else pending.push(line);
  }
  report();

  await lookUp(pending, identifierFor, (line, card) => resolvedByLine.set(line, { card }));
  report();

  // --- Pass 2: printing didn't exist -> newest printing by name --------------
  const printingMisses = pending.filter((l) => !resolvedByLine.has(l) && (l.set || l.collectorNumber || l.scryfallId));
  await lookUp(
    printingMisses,
    (l) => ({ name: l.name }),
    (line, card) => resolvedByLine.set(line, { card, printingFallback: true }),
  );

  // --- Pass 3: split / double-faced cards by front face ---------------------
  const faceMisses = pending.filter((l) => !resolvedByLine.has(l) && l.name.includes(" // "));
  await lookUp(
    faceMisses,
    (l) => ({ name: frontFace(l.name) }),
    (line, card) => resolvedByLine.set(line, { card }),
  );
  report();

  // --- Pass 4: fuzzy search for typos ---------------------------------------
  const unresolved: UnresolvedEntry[] = [];
  const stillMissing = pending.filter((l) => !resolvedByLine.has(l));
  const fuzzyBudget = options.maxFuzzyLookups ?? 25;
  const fuzzyByName = new Map<string, RawCard | null>();
  let autocompleteCalls = 0;
  for (const line of stillMissing) {
    const key = nameKey(line.name);
    if (!fuzzyByName.has(key) && fuzzyByName.size < fuzzyBudget) {
      fuzzyByName.set(key, await client.fuzzy(line.name).catch(() => null));
    }
    const guess = fuzzyByName.get(key) ?? null;
    if (guess && isCloseEnough(line.name, guess.name)) {
      const card = toCardData(guess);
      resolvedByLine.set(line, { card, correctedFrom: line.name });
      cache?.set(cacheKey({ name: line.name }), card);
      continue;
    }
    const suggestions = new Set<string>();
    if (guess) suggestions.add(guess.name);
    if (autocompleteCalls < fuzzyBudget) {
      autocompleteCalls++;
      const prefix = line.name.split(" ").slice(0, 2).join(" ");
      for (const s of await client.autocomplete(prefix).catch(() => [])) {
        if (suggestions.size >= 5) break;
        suggestions.add(s);
      }
    }
    unresolved.push({ line, suggestions: [...suggestions] });
  }
  report();

  const entries: ResolvedEntry[] = [];
  for (const line of wanted) {
    const hit = resolvedByLine.get(line);
    if (!hit) continue;
    entries.push({
      quantity: line.quantity,
      section: line.section,
      card: hit.card,
      line,
      printingFallback: hit.printingFallback,
      correctedFrom: hit.correctedFrom,
    });
  }

  return { name: parsed.name, entries, unresolved, issues: parsed.issues };

  async function lookUp(
    lines: ParsedLine[],
    toIdentifier: (line: ParsedLine) => Identifier,
    onHit: (line: ParsedLine, card: CardData) => void,
  ) {
    if (lines.length === 0) return;
    const byKey = new Map<string, { identifier: Identifier; lines: ParsedLine[] }>();
    for (const line of lines) {
      const identifier = toIdentifier(line);
      const key = cacheKey(identifier);
      const slot = byKey.get(key);
      if (slot) slot.lines.push(line);
      else byKey.set(key, { identifier, lines: [line] });
    }
    const { found } = await client.collection([...byKey.values()].map((v) => v.identifier));
    const index = buildIndex(found);
    for (const [key, { identifier, lines: group }] of byKey) {
      const raw = matchIdentifier(identifier, index);
      if (!raw) continue;
      const card = toCardData(raw);
      cache?.set(key, card);
      for (const line of group) onHit(line, card);
    }
  }
}

function identifierFor(line: ParsedLine): Identifier {
  if (line.scryfallId) return { id: line.scryfallId };
  if (line.set && line.collectorNumber) return { set: line.set, collector_number: line.collectorNumber };
  if (line.set) return { name: line.name, set: line.set };
  return { name: line.name };
}

export function cacheKey(identifier: Identifier): string {
  if ("id" in identifier) return `id:${identifier.id}`;
  if ("collector_number" in identifier) return `print:${identifier.set}:${identifier.collector_number}`.toLowerCase();
  if ("set" in identifier) return `nameset:${nameKey(identifier.name)}:${identifier.set.toLowerCase()}`;
  return `name:${nameKey(identifier.name)}`;
}

interface CardIndex {
  byId: Map<string, RawCard>;
  byPrint: Map<string, RawCard>;
  byName: Map<string, RawCard>;
  byNameSet: Map<string, RawCard>;
}

/** Scryfall may return cards in any order, so match them back by identifier, never by position. */
function buildIndex(cards: RawCard[]): CardIndex {
  const index: CardIndex = { byId: new Map(), byPrint: new Map(), byName: new Map(), byNameSet: new Map() };
  for (const card of cards) {
    index.byId.set(card.id, card);
    index.byPrint.set(`${card.set}:${card.collector_number}`.toLowerCase(), card);
    const names = new Set([card.name, frontFace(card.name), ...(card.card_faces?.map((f) => f.name) ?? [])]);
    for (const name of names) {
      const key = nameKey(name);
      if (!index.byName.has(key)) index.byName.set(key, card);
      index.byNameSet.set(`${key}:${card.set.toLowerCase()}`, card);
    }
  }
  return index;
}

function matchIdentifier(identifier: Identifier, index: CardIndex): RawCard | undefined {
  if ("id" in identifier) return index.byId.get(identifier.id);
  if ("collector_number" in identifier) {
    return index.byPrint.get(`${identifier.set}:${identifier.collector_number}`.toLowerCase());
  }
  if ("set" in identifier) return index.byNameSet.get(`${nameKey(identifier.name)}:${identifier.set.toLowerCase()}`);
  return index.byName.get(nameKey(identifier.name));
}

/** Accept a fuzzy match automatically only when it's clearly the same card with a typo. */
export function isCloseEnough(typed: string, actual: string): boolean {
  const a = nameKey(typed).replace(/[^a-z0-9]/g, "");
  const candidates = [actual, frontFace(actual)].map((n) => nameKey(n).replace(/[^a-z0-9]/g, ""));
  return candidates.some((b) => {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 6) return false;
    const allowed = a.length >= 14 ? 3 : 2;
    return editDistance(a, b) <= allowed;
  });
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = temp;
    }
  }
  return prev[b.length]!;
}
