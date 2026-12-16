import { cleanName } from "./normalize";
import type { DeckSection, ParsedDeck, ParsedLine, ParseIssue, SourceFormat } from "./types";

/**
 * Parse a pasted decklist in any of the common text formats:
 *
 * - Plain: "4 Lightning Bolt", "4x Lightning Bolt", "Lightning Bolt"
 * - Arena / Moxfield: "1 Sol Ring (CMM) 400", with Commander / Deck / Sideboard headers, *F* foil marks
 * - MTGO .txt: main deck, a blank line, then the sideboard
 * - MTGO / MWS: "SB: 2 Duress", "1 [M20] Duress"
 * - Archidekt text: "1x Sol Ring (cmm) 400 [Ramp,Commander{top}] ^Have,#37d67a^"
 * - TappedOut: "1x Atraxa, Praetors' Voice *CMDR*"
 * - Deckstats: "1 Sol Ring # !Commander"
 * - MTGO .dek XML and CSV exports (Moxfield, Archidekt, Deckbox)
 *
 * The parser never looks cards up; it only works out quantities, names,
 * printings and sections. Unreadable lines are reported, never dropped silently.
 */
export function parseDecklist(input: string): ParsedDeck {
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const firstContent = text.split("\n").find((l) => l.trim() !== "")?.trim() ?? "";

  if (/<\s*Deck[\s>]/i.test(text) && /<\s*Cards\s/i.test(text)) return parseDekXml(text);
  if (looksLikeCsvHeader(firstContent)) return parseCsv(text);
  return parseLines(text);
}

// ---------------------------------------------------------------------------
// Line-based formats
// ---------------------------------------------------------------------------

const SECTION_WORDS: Array<[RegExp, DeckSection | "ignore"]> = [
  [/^(commanders?|command zone|commander zone|general)$/, "commander"],
  [/^companions?$/, "companion"],
  [/^(deck|main|mainboard|main deck|maindeck|library)$/, "main"],
  [/^(sideboard|side ?board|side|sb)$/, "sideboard"],
  [/^(maybeboard|maybe|considering|acquireboard|wishlist|maybe board)$/, "maybeboard"],
  [/^tokens?( & emblems)?$/, "ignore"],
];

/** Headers that group cards by type. They don't change the section. */
const TYPE_HEADER =
  /^(creatures?|lands?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|spells?|other|nonland|non-creature|ramp|removal|draw|card draw|interaction|win ?cons?|wincons?)$/;

const ARCHIDEKT_CATEGORY_SECTION: Record<string, DeckSection> = {
  commander: "commander",
  commanders: "commander",
  companion: "companion",
  sideboard: "sideboard",
  maybeboard: "maybeboard",
  considering: "maybeboard",
};

interface Group {
  lines: ParsedLine[];
}

function parseLines(text: string): ParsedDeck {
  const rawLines = text.split("\n");
  const lines: ParsedLine[] = [];
  const issues: ParseIssue[] = [];
  let section: DeckSection = "main";
  let sawExplicitStructure = false;
  let sawSetCodes = false;
  let sawArenaHeader = false;
  let inAboutBlock = false;
  let deckName: string | undefined;
  let ignoring = false;

  const groups: Group[] = [{ lines: [] }];

  rawLines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const trimmed = rawLine.trim();

    if (trimmed === "") {
      inAboutBlock = false;
      if (groups.at(-1)!.lines.length > 0) groups.push({ lines: [] });
      return;
    }

    // Arena "About" block: "About" then "Name My Deck".
    if (/^about$/i.test(trimmed)) {
      inAboutBlock = true;
      sawArenaHeader = true;
      return;
    }
    if (inAboutBlock) {
      const m = /^name\s+(.+)$/i.exec(trimmed);
      if (m) deckName = m[1]!.trim();
      return;
    }

    // Section headers, with or without "//", "#", trailing ":" or a count: "Sideboard (15)".
    const headerText = trimmed
      .replace(/^(\/\/|#+)\s*/, "")
      .replace(/\s*[:]\s*$/, "")
      .replace(/\s*\(\d+\)\s*$/, "")
      .replace(/\s+\d+$/, "")
      .toLowerCase();
    const sectionHit = SECTION_WORDS.find(([pattern]) => pattern.test(headerText));
    if (sectionHit && !/^\d/.test(trimmed)) {
      sawExplicitStructure = true;
      if (/^(deck|commander|sideboard|companion)$/i.test(trimmed)) sawArenaHeader = true;
      if (sectionHit[1] === "ignore") {
        ignoring = true;
      } else {
        ignoring = false;
        section = sectionHit[1];
      }
      return;
    }
    if (TYPE_HEADER.test(headerText) && !/^\d/.test(trimmed)) {
      sawExplicitStructure = true;
      return;
    }

    // Comments.
    if (/^(\/\/|#)/.test(trimmed)) {
      const named = /^\/\/\s*(?:name|deck)\s*:\s*(.+)$/i.exec(trimmed);
      if (named && !deckName) deckName = named[1]!.trim();
      return;
    }
    if (ignoring) return;

    const parsed = parseCardLine(trimmed, section);
    if (!parsed) {
      issues.push({ lineNumber, raw: rawLine, message: "Couldn't read this line as a card." });
      return;
    }
    if (parsed.sbPrefix) sawExplicitStructure = true;
    if (parsed.line.set) sawSetCodes = true;
    const line: ParsedLine = { ...parsed.line, lineNumber, raw: rawLine };
    lines.push(line);
    groups.at(-1)!.lines.push(line);
  });

  // MTGO .txt: no headers, main deck, one blank line, then up to 15 sideboard cards.
  let sideboardFromBlankLine = false;
  const nonEmptyGroups = groups.filter((g) => g.lines.length > 0);
  if (!sawExplicitStructure && nonEmptyGroups.length === 2) {
    const [first, last] = nonEmptyGroups as [Group, Group];
    const firstCount = total(first.lines);
    const lastCount = total(last.lines);
    if (firstCount >= 40 && lastCount > 0 && lastCount <= 15) {
      for (const line of last.lines) if (line.section === "main") line.section = "sideboard";
      sideboardFromBlankLine = true;
    }
  }

  let detectedFormat: SourceFormat = "plain";
  if (sawArenaHeader || (sawSetCodes && lines.every((l) => l.set))) detectedFormat = "arena";
  if (lines.some((l) => l.tags?.length) && rawLines.some((l) => /\^[^^]+\^|\{top\}|\{noDeck\}/.test(l))) {
    detectedFormat = "archidekt";
  }

  return { name: deckName, lines, issues, detectedFormat, sideboardFromBlankLine };
}

function total(lines: ParsedLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}

interface CardLineResult {
  line: Omit<ParsedLine, "lineNumber" | "raw">;
  sbPrefix: boolean;
}

/** Read one card line. Returns null when there is no card name to be found. */
export function parseCardLine(input: string, currentSection: DeckSection = "main"): CardLineResult | null {
  let rest = input.trim();
  let section = currentSection;
  let sbPrefix = false;
  let markedCommander = false;
  let foil = false;
  let set: string | undefined;
  let collectorNumber: string | undefined;
  const tags: string[] = [];

  // "SB: 2 Duress" (MTGO, MWS).
  const sb = /^SB:\s*/i.exec(rest);
  if (sb) {
    section = "sideboard";
    sbPrefix = true;
    rest = rest.slice(sb[0].length);
  }

  // Quantity: "4 ", "4x ", "4 x ", "x4 ", "4\t".
  let quantity = 1;
  const qty = /^(\d{1,3})\s*[xX]?\s+|^[xX](\d{1,3})\s+/.exec(rest);
  if (qty) {
    quantity = Number(qty[1] ?? qty[2]);
    rest = rest.slice(qty[0].length);
  }

  // Archidekt tags "^Have,#37d67a^".
  rest = rest.replace(/\s*\^[^^]*\^/g, (match) => {
    tags.push(...match.replace(/[\s^]/g, "").split(",").filter((t) => t && !t.startsWith("#")));
    return "";
  });

  // Deckstats-style trailing comment "# !Commander".
  rest = rest.replace(/\s+#\s*(.*)$/, (_m, comment: string) => {
    if (/!\s*commander/i.test(comment)) markedCommander = true;
    return "";
  });

  // Markers: *CMDR*, *F*, *E*, *Foil*, (F).
  rest = rest.replace(/\s*\*(CMDR|Commander)\*/gi, () => {
    markedCommander = true;
    return "";
  });
  rest = rest.replace(/\s*(\*(F|E|Foil|Etched)\*|\((F|Foil)\))/gi, () => {
    foil = true;
    return "";
  });

  // Trailing bracket groups: Archidekt categories "[Ramp,Commander{top}]" or a set code "[CMM]".
  for (let guard = 0; guard < 3; guard++) {
    const bracket = /\s*\[([^\]]*)\]\s*$/.exec(rest);
    if (!bracket) break;
    const content = bracket[1]!.trim();
    rest = rest.slice(0, bracket.index);
    const setLike = /^([A-Za-z0-9]{2,6})(?::([\w-]+))?$/.exec(content);
    if (setLike && !isCategoryWord(content)) {
      set = setLike[1]!.toLowerCase();
      if (setLike[2]) collectorNumber = setLike[2];
      continue;
    }
    for (const rawCategory of content.split(",")) {
      const noDeck = /\{noDeck\}/i.test(rawCategory);
      const category = rawCategory.replace(/\{[^}]*\}/g, "").trim();
      if (!category) continue;
      tags.push(category);
      const mapped = ARCHIDEKT_CATEGORY_SECTION[category.toLowerCase()];
      if (mapped === "commander") markedCommander = true;
      else if (mapped) section = mapped;
      if (noDeck && section === "main") section = "maybeboard";
    }
  }

  // MWS prefix "[M20] Duress".
  const mws = /^\[([A-Za-z0-9]{2,6})\]\s+/.exec(rest);
  if (mws) {
    set = mws[1]!.toLowerCase();
    rest = rest.slice(mws[0].length);
  }

  // Set and collector number: "(CMM) 400", "(cmm) 400a", "(PLST) LRW-256", "(SLD) 1604★", "(ELD)".
  const printing = /\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([A-Za-z0-9\-★†]+))?\s*$/.exec(rest);
  if (printing) {
    set = printing[1]!.toLowerCase();
    if (printing[2]) collectorNumber = printing[2];
    rest = rest.slice(0, printing.index);
  }

  const name = cleanName(rest);
  if (!name || !/[A-Za-z]/.test(name)) return null;
  if (quantity < 1 || quantity > 250) return null;

  return {
    sbPrefix,
    line: {
      quantity,
      name,
      set,
      collectorNumber,
      foil: foil || undefined,
      section,
      tags: tags.length ? tags : undefined,
      markedCommander: markedCommander || undefined,
    },
  };
}

function isCategoryWord(content: string): boolean {
  return /^(ramp|draw|removal|lands?|commander|sideboard|maybeboard|creatures?|other|tutor|wipe|combo)$/i.test(content);
}

// ---------------------------------------------------------------------------
// MTGO .dek XML
// ---------------------------------------------------------------------------

function parseDekXml(text: string): ParsedDeck {
  const lines: ParsedLine[] = [];
  const issues: ParseIssue[] = [];
  const cardTag = /<\s*Cards\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = cardTag.exec(text))) {
    const attrs = readAttributes(match[1]!);
    const lineNumber = text.slice(0, match.index).split("\n").length;
    const name = attrs.name ? cleanName(decodeXml(attrs.name)) : "";
    const quantity = Number(attrs.quantity ?? "1");
    if (!name || !Number.isFinite(quantity) || quantity < 1) {
      issues.push({ lineNumber, raw: match[0], message: "Couldn't read this card entry." });
      continue;
    }
    lines.push({
      quantity,
      name,
      section: attrs.sideboard?.toLowerCase() === "true" ? "sideboard" : "main",
      lineNumber,
      raw: match[0],
    });
  }
  return { lines, issues, detectedFormat: "mtgo-dek" };
}

function readAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attr = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attr.exec(source))) attrs[m[1]!.toLowerCase()] = m[3] ?? m[4] ?? "";
  return attrs;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

// ---------------------------------------------------------------------------
// CSV (Moxfield, Archidekt, Deckbox collection-style exports)
// ---------------------------------------------------------------------------

function looksLikeCsvHeader(line: string): boolean {
  if (!line.includes(",")) return false;
  const cells = splitCsvRow(line).map((c) => c.trim().toLowerCase());
  const hasName = cells.some((c) => c === "name" || c === "card name" || c === "card");
  const hasCount = cells.some((c) => ["count", "quantity", "qty", "amount"].includes(c));
  return hasName && hasCount;
}

function parseCsv(text: string): ParsedDeck {
  const rows = text.split("\n");
  const header = splitCsvRow(rows[0] ?? "").map((c) => c.trim().toLowerCase());
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iCount = col("count", "quantity", "qty", "amount");
  const iName = col("name", "card name", "card");
  const iSet = col("edition", "set", "set code", "edition code");
  const iNumber = col("collector number", "collector_number", "card number", "number");
  const iBoard = col("board", "section", "category");
  const iFoil = col("foil", "finish");
  const iScryfall = col("scryfall id", "scryfall_id");

  const lines: ParsedLine[] = [];
  const issues: ParseIssue[] = [];
  rows.slice(1).forEach((row, i) => {
    if (row.trim() === "") return;
    const cells = splitCsvRow(row);
    const lineNumber = i + 2;
    const name = cleanName(cells[iName] ?? "");
    const quantity = Number((cells[iCount] ?? "1").trim() || "1");
    if (!name || !Number.isFinite(quantity) || quantity < 1) {
      issues.push({ lineNumber, raw: row, message: "Couldn't read this row." });
      return;
    }
    const board = (cells[iBoard] ?? "").trim().toLowerCase();
    let section: DeckSection = "main";
    if (/command/.test(board)) section = "commander";
    else if (/side/.test(board)) section = "sideboard";
    else if (/maybe|consider/.test(board)) section = "maybeboard";
    else if (/companion/.test(board)) section = "companion";
    const setCell = (cells[iSet] ?? "").trim();
    lines.push({
      quantity,
      name,
      set: /^[A-Za-z0-9]{2,6}$/.test(setCell) ? setCell.toLowerCase() : undefined,
      collectorNumber: (cells[iNumber] ?? "").trim() || undefined,
      scryfallId: (cells[iScryfall] ?? "").trim() || undefined,
      foil: /foil|etched|true|yes/i.test(cells[iFoil] ?? "") || undefined,
      section,
      markedCommander: section === "commander" || undefined,
      lineNumber,
      raw: row,
    });
  });
  return { lines, issues, detectedFormat: "csv" };
}

export function splitCsvRow(row: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i]!;
    if (quoted) {
      if (ch === '"' && row[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}
