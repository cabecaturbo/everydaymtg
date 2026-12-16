/**
 * Table codes are three short words, easy to read out on a call:
 * "amber-goblin-tide". 48³ ≈ 110,000 combinations is plenty for a group
 * of friends; the server rejects a code that's already in use.
 */
const WORDS = [
  "amber", "ash", "bloom", "bolt", "brass", "cinder", "comet", "coral", "crown", "dawn", "drake", "dusk",
  "ember", "fable", "fern", "flint", "frost", "gale", "glade", "goblin", "grove", "harbor", "hex", "ivy",
  "jade", "kestrel", "lantern", "lotus", "marsh", "mire", "moth", "nova", "oak", "opal", "quill", "raven",
  "reef", "rune", "sable", "shard", "spark", "spire", "storm", "thorn", "tide", "vale", "wisp", "wyrm",
];

export function newTableCode(rand: () => number = Math.random): string {
  const pick = () => WORDS[Math.floor(rand() * WORDS.length)]!;
  return `${pick()}-${pick()}-${pick()}`;
}

/** Accepts "Amber Goblin Tide", "amber goblin-tide", a pasted /play/… link, and so on. */
export function normalizeTableCode(input: string): string | null {
  const fromLink = /\/play\/([a-z-]+)/i.exec(input)?.[1];
  const words = (fromLink ?? input)
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  return words.length === 3 ? words.join("-") : null;
}
