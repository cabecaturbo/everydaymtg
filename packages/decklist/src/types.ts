export type DeckSection = "commander" | "companion" | "main" | "sideboard" | "maybeboard";

export type DeckFormat = "commander" | "modern" | "standard";

/** One line of a pasted decklist after parsing, before any card lookup. */
export interface ParsedLine {
  quantity: number;
  /** Card name as typed, cleaned up (straight quotes, " // " for split cards). */
  name: string;
  /** Set code in lower case, when the line gave one. */
  set?: string;
  collectorNumber?: string;
  /** Scryfall id, when the source gave one (Archidekt does). */
  scryfallId?: string;
  foil?: boolean;
  section: DeckSection;
  /** 1-based line number in the original text, for error messages. */
  lineNumber: number;
  raw: string;
  /** Deck-builder categories or tags found on the line (Archidekt, Moxfield). */
  tags?: string[];
  /** True when the line itself marked the card as a commander (*CMDR*, [Commander], # !Commander). */
  markedCommander?: boolean;
}

export interface ParseIssue {
  lineNumber: number;
  raw: string;
  message: string;
}

export interface ParsedDeck {
  name?: string;
  /** Format hinted by the source, if any. */
  formatHint?: DeckFormat;
  lines: ParsedLine[];
  issues: ParseIssue[];
  /** Which text format the parser recognised, for display and debugging. */
  detectedFormat: SourceFormat;
  /** True when a blank line was used to split main deck from sideboard (MTGO style). */
  sideboardFromBlankLine?: boolean;
}

export type SourceFormat =
  | "plain"
  | "arena"
  | "mtgo-dek"
  | "csv"
  | "archidekt"
  | "moxfield"
  | "unknown";

/** The fields of a Scryfall card that Everyday MTG needs. */
export interface CardData {
  id: string;
  oracleId?: string;
  name: string;
  layout: string;
  manaCost?: string;
  cmc: number;
  typeLine: string;
  oracleText?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  colors?: string[];
  colorIdentity: string[];
  keywords: string[];
  legalities: Record<string, string>;
  set: string;
  setName?: string;
  collectorNumber: string;
  rarity?: string;
  artist?: string;
  imageNormal?: string;
  imageSmall?: string;
  imageArtCrop?: string;
  faces?: Array<{
    name: string;
    manaCost?: string;
    typeLine?: string;
    oracleText?: string;
    imageNormal?: string;
    imageSmall?: string;
  }>;
}

export interface ResolvedEntry {
  quantity: number;
  section: DeckSection;
  card: CardData;
  line: ParsedLine;
  /** Set when the exact printing wasn't found and the newest printing by name was used. */
  printingFallback?: boolean;
  /** Set when a misspelled name was fixed automatically: the name as typed. */
  correctedFrom?: string;
}

export interface UnresolvedEntry {
  line: ParsedLine;
  /** Best guesses, most likely first. */
  suggestions: string[];
}

export interface ResolvedDeck {
  name?: string;
  entries: ResolvedEntry[];
  unresolved: UnresolvedEntry[];
  issues: ParseIssue[];
}

export type ProblemSeverity = "error" | "warning";

export interface LegalityProblem {
  severity: ProblemSeverity;
  message: string;
  cardNames?: string[];
}

export interface LegalityReport {
  format: DeckFormat;
  legal: boolean;
  problems: LegalityProblem[];
  counts: {
    main: number;
    sideboard: number;
    commanders: number;
  };
}

export interface CommanderGuess {
  commanders: string[];
  /** How sure the guess is, for the UI to decide whether to ask. */
  confidence: "certain" | "likely" | "guess" | "none";
  /** Plain-language reason, shown to the player. */
  reason: string;
}
