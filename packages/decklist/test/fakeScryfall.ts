import type { RawCard } from "../src/scryfall";

/** A tiny card database that behaves like Scryfall's API for the endpoints we use. */

type Legal = "legal" | "not_legal" | "banned" | "restricted";

function card(
  name: string,
  set: string,
  collector: string,
  typeLine: string,
  identity: string[],
  legal: { commander?: Legal; modern?: Legal; standard?: Legal },
  extra: Partial<RawCard> = {},
): RawCard {
  return {
    id: `id-${set}-${collector}`,
    oracle_id: `oracle-${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
    name,
    layout: "normal",
    type_line: typeLine,
    cmc: 1,
    color_identity: identity,
    keywords: [],
    legalities: {
      commander: legal.commander ?? "legal",
      modern: legal.modern ?? "legal",
      standard: legal.standard ?? "not_legal",
    },
    set,
    collector_number: collector,
    image_uris: { normal: `https://cards.scryfall.io/normal/${set}/${collector}.jpg` },
    ...extra,
  };
}

const BASICS = ["Plains", "Island", "Swamp", "Mountain", "Forest"].map((n, i) =>
  card(n, "fdn", String(272 + i), `Basic Land — ${n}`, [], { standard: "legal" }),
);

export const CARDS: RawCard[] = [
  ...BASICS,
  card("Sol Ring", "cmm", "400", "Artifact", [], { modern: "not_legal" }),
  card("Sol Ring", "c21", "263", "Artifact", [], { modern: "not_legal" }),
  card("Arcane Signet", "cmm", "369", "Artifact", [], { modern: "not_legal" }),
  card("Lightning Bolt", "2xm", "129", "Instant", ["R"], {}),
  card("Duress", "m20", "96", "Sorcery", ["B"], { standard: "legal" }),
  card("Counterspell", "mh2", "267", "Instant", ["U"], {}),
  card("Llanowar Elves", "dom", "168", "Creature — Elf Druid", ["G"], { standard: "legal" }),
  card("Krark-Clan Ironworks", "5dn", "134", "Artifact", [], { modern: "banned" }),
  card("Aether Vial", "dst", "91", "Artifact", [], {}),
  card("Lim-Dûl's Vault", "all", "153", "Instant", ["U", "B"], { modern: "not_legal" }),
  card("Relentless Rats", "m11", "111", "Creature — Rat", ["B"], {}, {
    oracle_text: "Relentless Rats gets +1/+1 for each other creature you control named Relentless Rats.\nA deck can have any number of cards named Relentless Rats.",
  }),
  card("Seven Dwarves", "eld", "140", "Creature — Dwarf", ["R"], {}, {
    oracle_text: "Seven Dwarves gets +1/+1 for each other creature you control named Seven Dwarves.\nA deck can have up to seven cards named Seven Dwarves.",
  }),
  card("Fire // Ice", "mh2", "290", "Instant // Instant", ["U", "R"], {}, {
    layout: "split",
    card_faces: [
      { name: "Fire", type_line: "Instant" },
      { name: "Ice", type_line: "Instant" },
    ],
  }),
  card("Delver of Secrets // Insectile Aberration", "isd", "51", "Creature — Human Wizard // Creature — Human Insect", ["U"], {}, {
    layout: "transform",
    image_uris: undefined,
    card_faces: [
      { name: "Delver of Secrets", type_line: "Creature — Human Wizard", image_uris: { normal: "https://cards.scryfall.io/normal/front/delver.jpg" } },
      { name: "Insectile Aberration", type_line: "Creature — Human Insect" },
    ],
  }),
  card("Atraxa, Praetors' Voice", "2xm", "190", "Legendary Creature — Phyrexian Angel Horror", ["W", "U", "B", "G"], { modern: "not_legal" }),
  card("Hazezon, Shaper of Sand", "otj", "211", "Legendary Creature — Human Wizard", ["R", "G", "W"], { modern: "not_legal" }),
  card("Trazyn the Infinite", "40k", "65", "Legendary Artifact Creature — Necron", ["B"], { modern: "not_legal" }),
  card("Thrasios, Triton Hero", "c16", "46", "Legendary Creature — Merfolk Wizard", ["G", "U"], { modern: "not_legal" }, {
    keywords: ["Partner"],
    oracle_text: "{4}: Scry 1, then reveal the top card of your library.\nPartner (You can have two commanders if both have partner.)",
  }),
  card("Tymna the Weaver", "c16", "48", "Legendary Creature — Human Cleric", ["W", "B"], { modern: "not_legal" }, {
    keywords: ["Lifelink", "Partner"],
    oracle_text: "Lifelink\nAt the beginning of your postcombat main phase...\nPartner (You can have two commanders if both have partner.)",
  }),
  card("Teferi, Temporal Archmage", "c14", "21", "Legendary Planeswalker — Teferi", ["U"], { modern: "not_legal" }, {
    oracle_text: "+1: Look at the top two cards...\nTeferi, Temporal Archmage can be your commander.",
  }),
  card("Grist, the Hunger Tide", "mh1", "202", "Legendary Planeswalker — Grist", ["B", "G"], {}),
  card("Exploration", "usg", "250", "Enchantment", ["G"], { modern: "not_legal" }),
];

/** Filler cards for batching tests: "Test Card 1" ... "Test Card 200". */
for (let i = 1; i <= 200; i++) {
  CARDS.push(card(`Test Card ${i}`, "tst", String(i), "Artifact", [], {}));
}

function key(s: string) {
  return s.toLowerCase();
}

function matchesName(c: RawCard, name: string): boolean {
  if (key(c.name) === key(name)) return true;
  if ((c.layout === "transform" || c.layout === "modal_dfc") && c.card_faces?.[0] && key(c.card_faces[0].name) === key(name)) {
    return true;
  }
  return false;
}

function newestByName(name: string): RawCard | undefined {
  return CARDS.find((c) => matchesName(c, name));
}

function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

function strip(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export interface FakeScryfall {
  fetch: typeof fetch;
  requests: Array<{ path: string; body?: unknown }>;
}

export function createFakeScryfall(options: { reverseOrder?: boolean; failFirstWith429?: boolean } = {}): FakeScryfall {
  const requests: FakeScryfall["requests"] = [];
  let sent429 = false;
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path: url.pathname + url.search, body });

    if (options.failFirstWith429 && !sent429) {
      sent429 = true;
      return json(429, { object: "error" }, { "Retry-After": "0" });
    }

    if (url.pathname === "/cards/collection") {
      const identifiers = (body as { identifiers: Array<Record<string, string>> }).identifiers;
      if (identifiers.length > 75) return json(422, { object: "error", details: "Too many identifiers" });
      const data: RawCard[] = [];
      const notFound: unknown[] = [];
      for (const id of identifiers) {
        let hit: RawCard | undefined;
        if (id.id) hit = CARDS.find((c) => c.id === id.id);
        else if (id.collector_number) hit = CARDS.find((c) => c.set === id.set && c.collector_number === id.collector_number);
        else if (id.set) hit = CARDS.find((c) => matchesName(c, id.name!) && c.set === id.set);
        else if (id.name) hit = newestByName(id.name);
        if (hit) data.push(hit);
        else notFound.push(id);
      }
      if (options.reverseOrder) data.reverse();
      return json(200, { object: "list", not_found: notFound, data });
    }

    if (url.pathname === "/cards/named") {
      const q = url.searchParams.get("fuzzy") ?? "";
      let best: RawCard | undefined;
      let bestD = Infinity;
      for (const c of CARDS) {
        const d = distance(strip(q), strip(c.name));
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (!best || bestD > Math.max(3, q.length / 3)) return json(404, { object: "error" });
      return json(200, best);
    }

    if (url.pathname === "/cards/autocomplete") {
      const q = strip(url.searchParams.get("q") ?? "");
      const names = [...new Set(CARDS.map((c) => c.name))].filter((n) => strip(n).startsWith(q)).slice(0, 20);
      return json(200, { object: "catalog", data: names });
    }

    return json(404, { object: "error" });
  }) as typeof fetch;

  return { fetch: fakeFetch, requests };
}
