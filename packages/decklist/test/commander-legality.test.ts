import { describe, expect, it } from "vitest";
import { applyCommanders, detectCommanders } from "../src/commander";
import { importDeck } from "../src/import";
import { checkLegality } from "../src/legality";
import { parseDecklist } from "../src/parse";
import { resolveDeck } from "../src/resolve";
import { ScryfallClient } from "../src/scryfall";
import { parseArchidektJson, detectInput } from "../src/sources";
import { createFakeScryfall } from "./fakeScryfall";

const newClient = () => new ScryfallClient({ fetch: createFakeScryfall().fetch, minIntervalMs: 0, sleep: async () => {} });

/** A legal 100-card mono-black Trazyn list: commander + 99. */
function trazynList({ commanderFirst = true, marked = false } = {}) {
  const commander = marked ? "1 Trazyn the Infinite *CMDR*" : "1 Trazyn the Infinite";
  const rest = ["1 Sol Ring", "1 Arcane Signet", "1 Duress", ...Array.from({ length: 61 }, (_, i) => `1 Test Card ${i + 1}`), "35 Swamp"];
  return (commanderFirst ? [commander, ...rest] : [...rest, "", commander]).join("\n");
}

describe("finding the commander", () => {
  it("trusts an explicit mark", async () => {
    const deck = await resolveDeck(parseDecklist(trazynList({ marked: true, commanderFirst: false })), newClient());
    expect(detectCommanders(deck)).toMatchObject({ commanders: ["Trazyn the Infinite"], confidence: "certain" });
  });

  it("uses the first card of a 100-card list", async () => {
    const deck = await resolveDeck(parseDecklist(trazynList()), newClient());
    expect(detectCommanders(deck)).toMatchObject({ commanders: ["Trazyn the Infinite"], confidence: "likely" });
  });

  it("uses a lone legend listed after the other 99 (MTGO style)", async () => {
    const deck = await resolveDeck(parseDecklist(trazynList({ commanderFirst: false })), newClient());
    expect(detectCommanders(deck)).toMatchObject({ commanders: ["Trazyn the Infinite"], confidence: "likely" });
  });

  it("pairs partners listed first", async () => {
    const list = ["1 Thrasios, Triton Hero", "1 Tymna the Weaver", ...Array.from({ length: 63 }, (_, i) => `1 Test Card ${i + 1}`), "35 Island"].join("\n");
    const deck = await resolveDeck(parseDecklist(list), newClient());
    expect(detectCommanders(deck).commanders).toEqual(["Thrasios, Triton Hero", "Tymna the Weaver"]);
  });

  it("accepts planeswalkers that say they can be your commander", async () => {
    const list = ["1 Teferi, Temporal Archmage", ...Array.from({ length: 64 }, (_, i) => `1 Test Card ${i + 1}`), "35 Island"].join("\n");
    const deck = await resolveDeck(parseDecklist(list), newClient());
    expect(detectCommanders(deck).commanders).toEqual(["Teferi, Temporal Archmage"]);
  });

  it("asks when it can't tell", async () => {
    const deck = await resolveDeck(parseDecklist("1 Sol Ring\n1 Atraxa, Praetors' Voice\n1 Hazezon, Shaper of Sand\n1 Island"), newClient());
    expect(detectCommanders(deck).confidence).toBe("none");
  });
});

describe("legality", () => {
  it("passes a legal Commander deck", async () => {
    let deck = await resolveDeck(parseDecklist(trazynList()), newClient());
    deck = applyCommanders(deck, ["Trazyn the Infinite"]);
    const report = checkLegality(deck, "commander");
    expect(report.problems).toEqual([]);
    expect(report).toMatchObject({ legal: true, counts: { main: 99, commanders: 1, sideboard: 0 } });
  });

  it("flags colours outside the commander, duplicates and size", async () => {
    let deck = await resolveDeck(parseDecklist("1 Trazyn the Infinite\n1 Counterspell\n2 Sol Ring\n10 Swamp"), newClient());
    deck = applyCommanders(deck, ["Trazyn the Infinite"]);
    const messages = checkLegality(deck, "commander").problems.map((p) => p.message);
    expect(messages.some((m) => m.includes("outside your commander's colours"))).toBe(true);
    expect(messages.some((m) => m.includes("one copy of each card"))).toBe(true);
    expect(messages.some((m) => m.includes("exactly 100 cards"))).toBe(true);
  });

  it("lets basic lands and 'any number' cards break the copy limit", async () => {
    const deck = await resolveDeck(parseDecklist("30 Swamp\n30 Relentless Rats\n5 Seven Dwarves"), newClient());
    const messages = checkLegality(deck, "modern").problems.map((p) => p.message);
    expect(messages.some((m) => m.includes("four copies"))).toBe(false);
    const tooManyDwarves = await resolveDeck(parseDecklist("52 Swamp\n8 Seven Dwarves"), newClient());
    expect(checkLegality(tooManyDwarves, "modern").problems.some((p) => p.cardNames?.includes("Seven Dwarves"))).toBe(true);
  });

  it("flags banned cards, deck size and sideboard size in Modern", async () => {
    const side = Array.from({ length: 16 }, (_, i) => `SB: 1 Test Card ${i + 1}`).join("\n");
    const deck = await resolveDeck(parseDecklist(`4 Krark-Clan Ironworks\n50 Mountain\n${side}`), newClient());
    const report = checkLegality(deck, "modern");
    expect(report.legal).toBe(false);
    const messages = report.problems.map((p) => p.message);
    expect(messages.some((m) => m.includes("banned in Modern"))).toBe(true);
    expect(messages.some((m) => m.includes("at least 60"))).toBe(true);
    expect(messages.some((m) => m.includes("up to 15"))).toBe(true);
  });

  it("flags cards that aren't Standard-legal", async () => {
    const deck = await resolveDeck(parseDecklist("4 Lightning Bolt\n56 Mountain"), newClient());
    const report = checkLegality(deck, "standard");
    expect(report.problems[0]).toMatchObject({ cardNames: ["Lightning Bolt"] });
  });
});

describe("links and the full import", () => {
  it("recognises deck links", () => {
    expect(detectInput("https://archidekt.com/decks/19345263/yurikoninjas_v3")).toEqual({ kind: "archidekt", deckId: "19345263" });
    expect(detectInput("archidekt.com/decks/123")).toEqual({ kind: "archidekt", deckId: "123" });
    expect(detectInput("https://www.moxfield.com/decks/abc123XYZ")).toEqual({ kind: "moxfield", deckId: "abc123XYZ" });
    expect(detectInput("https://tappedout.net/mtg-decks/foo/")).toEqual({ kind: "unsupported-url", host: "tappedout.net" });
    expect(detectInput("1 Sol Ring")).toEqual({ kind: "text" });
  });

  it("reads Archidekt deck JSON, including categories left out of the deck", () => {
    const parsed = parseArchidektJson({
      name: "Necron Gallery",
      categories: [
        { name: "Commander", includedInDeck: true },
        { name: "Ramp", includedInDeck: true },
        { name: "Cuts", includedInDeck: false },
      ],
      cards: [
        { quantity: 1, categories: ["Commander"], card: { uid: "id-40k-65", collectorNumber: "65", edition: { editioncode: "40k" }, oracleCard: { name: "Trazyn the Infinite" } } },
        { quantity: 1, categories: ["Ramp"], card: { uid: "id-cmm-400", oracleCard: { name: "Sol Ring" } } },
        { quantity: 1, categories: ["Cuts"], card: { oracleCard: { name: "Exploration" } } },
      ],
    });
    expect(parsed.name).toBe("Necron Gallery");
    expect(parsed.formatHint).toBe("commander");
    expect(parsed.lines.map((l) => [l.name, l.section])).toEqual([
      ["Trazyn the Infinite", "commander"],
      ["Sol Ring", "main"],
      ["Exploration", "maybeboard"],
    ]);
    expect(parsed.lines[0]!.scryfallId).toBe("id-40k-65");
  });

  it("imports a pasted Commander list end to end", async () => {
    const result = await importDeck(trazynList(), { client: newClient() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.format).toBe("commander");
    expect(result.commander.commanders).toEqual(["Trazyn the Infinite"]);
    expect(result.legality.legal).toBe(true);
  });

  it("explains Moxfield links instead of failing", async () => {
    const result = await importDeck("https://moxfield.com/decks/abc", { client: newClient() });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toContain("Export");
  });

  it("imports an Archidekt link through the provided fetcher", async () => {
    const result = await importDeck("https://archidekt.com/decks/42/x", {
      client: newClient(),
      fetchArchidekt: async (id) => {
        expect(id).toBe("42");
        return { name: "Tiny", cards: [{ quantity: 4, categories: [], card: { oracleCard: { name: "Lightning Bolt" } } }] };
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.deck.entries[0]!.card.name).toBe("Lightning Bolt");
  });

  it("gives a plain message for an empty paste", async () => {
    expect(await importDeck("   ", { client: newClient() })).toEqual({ ok: false, message: expect.stringContaining("Paste") });
  });
});
