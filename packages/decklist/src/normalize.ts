/**
 * Card-name clean-up shared by the parser and the resolver.
 */

const QUOTES: Array<[RegExp, string]> = [
  [/[‘’‚‛′`´]/g, "'"],
  [/[“”„‟″]/g, '"'],
  [/[–—−]/g, "-"],
  [/ /g, " "],
];

/** Tidy a card name as typed: straight quotes, single spaces, " // " for split and double-faced cards. */
export function cleanName(input: string): string {
  let name = input;
  for (const [pattern, replacement] of QUOTES) name = name.replace(pattern, replacement);
  name = name.replace(/Æ/g, "Ae").replace(/æ/g, "ae");
  // Split and double-faced cards: "Fire/Ice", "Fire // Ice", "Fire//Ice" -> "Fire // Ice".
  name = name.replace(/\s*\/{1,2}\s*/g, " // ");
  name = name.replace(/\s+/g, " ").trim();
  return name;
}

/** Comparison key: lower case, no accents, no punctuation apart from the face separator. */
export function nameKey(input: string): string {
  return cleanName(input)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The front face of a split or double-faced name: "Delver of Secrets // Insectile Aberration" -> "Delver of Secrets". */
export function frontFace(name: string): string {
  const idx = name.indexOf(" // ");
  return idx === -1 ? name : name.slice(0, idx);
}

export const BASIC_LAND_NAMES = new Set([
  "plains",
  "island",
  "swamp",
  "mountain",
  "forest",
  "wastes",
  "snowcovered plains",
  "snowcovered island",
  "snowcovered swamp",
  "snowcovered mountain",
  "snowcovered forest",
]);

export function isBasicLandName(name: string): boolean {
  return BASIC_LAND_NAMES.has(nameKey(name));
}
