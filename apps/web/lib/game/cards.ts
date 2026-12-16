/**
 * The small card pool used by the demo table. The real game gets every card
 * and every rule from the rules engine on the table server; this pool only
 * exists so the interface can be built and played with before that's running.
 */

export type DemoEffect =
  | { kind: "damage"; amount: number; targets: "any" | "creature" | "player" }
  | { kind: "destroy"; targets: "creature" }
  | { kind: "draw"; amount: number }
  | { kind: "counter" }
  | { kind: "gainLife"; amount: number };

export interface DemoCardDef {
  name: string;
  manaCost: string;
  cmc: number;
  typeLine: string;
  oracleText: string;
  power?: number;
  toughness?: number;
  kind: "land" | "creature" | "artifact" | "instant" | "sorcery";
  /** Mana the permanent makes when tapped (lands, mana rocks). */
  produces?: number;
  effect?: DemoEffect;
  legendary?: boolean;
}

export const DEMO_CARDS: Record<string, DemoCardDef> = {
  Swamp: { name: "Swamp", manaCost: "", cmc: 0, typeLine: "Basic Land — Swamp", oracleText: "({T}: Add {B}.)", kind: "land", produces: 1 },
  Island: { name: "Island", manaCost: "", cmc: 0, typeLine: "Basic Land — Island", oracleText: "({T}: Add {U}.)", kind: "land", produces: 1 },
  Mountain: { name: "Mountain", manaCost: "", cmc: 0, typeLine: "Basic Land — Mountain", oracleText: "({T}: Add {R}.)", kind: "land", produces: 1 },
  Forest: { name: "Forest", manaCost: "", cmc: 0, typeLine: "Basic Land — Forest", oracleText: "({T}: Add {G}.)", kind: "land", produces: 1 },
  "Sol Ring": { name: "Sol Ring", manaCost: "{1}", cmc: 1, typeLine: "Artifact", oracleText: "{T}: Add {C}{C}.", kind: "artifact", produces: 2 },
  "Llanowar Elves": { name: "Llanowar Elves", manaCost: "{G}", cmc: 1, typeLine: "Creature — Elf Druid", oracleText: "{T}: Add {G}.", kind: "creature", power: 1, toughness: 1 },
  "Grizzly Bears": { name: "Grizzly Bears", manaCost: "{1}{G}", cmc: 2, typeLine: "Creature — Bear", oracleText: "", kind: "creature", power: 2, toughness: 2 },
  "Vampire Nighthawk": { name: "Vampire Nighthawk", manaCost: "{1}{B}{B}", cmc: 3, typeLine: "Creature — Vampire Shaman", oracleText: "Flying, deathtouch, lifelink", kind: "creature", power: 2, toughness: 3 },
  "Hill Giant": { name: "Hill Giant", manaCost: "{3}{R}", cmc: 4, typeLine: "Creature — Giant", oracleText: "", kind: "creature", power: 3, toughness: 3 },
  "Serra Angel": { name: "Serra Angel", manaCost: "{3}{W}{W}", cmc: 5, typeLine: "Creature — Angel", oracleText: "Flying, vigilance", kind: "creature", power: 4, toughness: 4 },
  "Colossal Dreadmaw": { name: "Colossal Dreadmaw", manaCost: "{4}{G}{G}", cmc: 6, typeLine: "Creature — Dinosaur", oracleText: "Trample", kind: "creature", power: 6, toughness: 6 },
  "Lightning Bolt": { name: "Lightning Bolt", manaCost: "{R}", cmc: 1, typeLine: "Instant", oracleText: "Lightning Bolt deals 3 damage to any target.", kind: "instant", effect: { kind: "damage", amount: 3, targets: "any" } },
  "Doom Blade": { name: "Doom Blade", manaCost: "{1}{B}", cmc: 2, typeLine: "Instant", oracleText: "Destroy target nonblack creature.", kind: "instant", effect: { kind: "destroy", targets: "creature" } },
  Divination: { name: "Divination", manaCost: "{2}{U}", cmc: 3, typeLine: "Sorcery", oracleText: "Draw two cards.", kind: "sorcery", effect: { kind: "draw", amount: 2 } },
  Counterspell: { name: "Counterspell", manaCost: "{U}{U}", cmc: 2, typeLine: "Instant", oracleText: "Counter target spell.", kind: "instant", effect: { kind: "counter" } },
  "Healing Salve": { name: "Healing Salve", manaCost: "{W}", cmc: 1, typeLine: "Instant", oracleText: "You gain 3 life.", kind: "instant", effect: { kind: "gainLife", amount: 3 } },
  "Trazyn the Infinite": { name: "Trazyn the Infinite", manaCost: "{4}{B}{B}", cmc: 6, typeLine: "Legendary Artifact Creature — Necron", oracleText: "Deathtouch", kind: "creature", power: 4, toughness: 6, legendary: true },
  "Atraxa, Praetors' Voice": { name: "Atraxa, Praetors' Voice", manaCost: "{G}{W}{U}{B}", cmc: 4, typeLine: "Legendary Creature — Phyrexian Angel Horror", oracleText: "Flying, vigilance, deathtouch, lifelink", kind: "creature", power: 4, toughness: 4, legendary: true },
  "Krenko, Mob Boss": { name: "Krenko, Mob Boss", manaCost: "{2}{R}{R}", cmc: 4, typeLine: "Legendary Creature — Goblin Warrior", oracleText: "{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.", kind: "creature", power: 3, toughness: 3, legendary: true },
  "Hazezon, Shaper of Sand": { name: "Hazezon, Shaper of Sand", manaCost: "{R}{G}{W}", cmc: 3, typeLine: "Legendary Creature — Human Wizard", oracleText: "Desertwalk", kind: "creature", power: 3, toughness: 3, legendary: true },
};

/** Card art straight from Scryfall (a redirect to the image, untouched). */
export function scryfallImage(name: string): string {
  return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;
}

export function demoDeck(land: string): string[] {
  const deck: string[] = [];
  for (let i = 0; i < 17; i++) deck.push(land);
  deck.push("Sol Ring", "Llanowar Elves", "Llanowar Elves");
  for (let i = 0; i < 3; i++) deck.push("Grizzly Bears");
  deck.push("Vampire Nighthawk", "Vampire Nighthawk", "Hill Giant", "Hill Giant", "Serra Angel", "Colossal Dreadmaw");
  deck.push("Lightning Bolt", "Lightning Bolt", "Doom Blade", "Divination", "Counterspell", "Counterspell", "Healing Salve");
  return deck;
}
