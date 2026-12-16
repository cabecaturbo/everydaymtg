import { describe, expect, it } from "vitest";
import { parseDecklist } from "../src/parse";
import { resolveDeck } from "../src/resolve";
import { MemoryCardCache, ScryfallClient } from "../src/scryfall";
import { createFakeScryfall } from "./fakeScryfall";

function client(fake = createFakeScryfall()) {
  return { fake, client: new ScryfallClient({ fetch: fake.fetch, minIntervalMs: 0, sleep: async () => {} }) };
}

describe("resolveDeck", () => {
  it("finds exact printings and matches results by identifier, not order", async () => {
    const { client: c } = client(createFakeScryfall({ reverseOrder: true }));
    const deck = await resolveDeck(parseDecklist("1 Sol Ring (C21) 263\n1 Arcane Signet\n4 Lightning Bolt (2XM) 129"), c);
    expect(deck.unresolved).toEqual([]);
    expect(deck.entries.map((e) => [e.card.name, e.card.set, e.quantity])).toEqual([
      ["Sol Ring", "c21", 1],
      ["Arcane Signet", "cmm", 1],
      ["Lightning Bolt", "2xm", 4],
    ]);
  });

  it("sends at most 75 identifiers per request", async () => {
    const { fake, client: c } = client();
    const list = Array.from({ length: 160 }, (_, i) => `1 Test Card ${i + 1}`).join("\n");
    const deck = await resolveDeck(parseDecklist(list), c);
    expect(deck.entries).toHaveLength(160);
    const posts = fake.requests.filter((r) => r.path === "/cards/collection");
    expect(posts).toHaveLength(3);
    for (const p of posts) expect((p.body as { identifiers: unknown[] }).identifiers.length).toBeLessThanOrEqual(75);
  });

  it("looks each distinct card up once", async () => {
    const { fake, client: c } = client();
    await resolveDeck(parseDecklist("2 Island\n3 Island\nSB: 1 Island"), c);
    const ids = (fake.requests[0]!.body as { identifiers: unknown[] }).identifiers;
    expect(ids).toHaveLength(1);
  });

  it("falls back to the newest printing when the printing doesn't exist", async () => {
    const { client: c } = client();
    const deck = await resolveDeck(parseDecklist("1 Sol Ring (XYZ) 999"), c);
    expect(deck.entries[0]).toMatchObject({ printingFallback: true });
    expect(deck.entries[0]!.card.name).toBe("Sol Ring");
  });

  it("finds split and double-faced cards", async () => {
    const { client: c } = client();
    const deck = await resolveDeck(parseDecklist("1 Fire/Ice\n1 Delver of Secrets // Insectile Aberration\n1 Delver of Secrets"), c);
    expect(deck.unresolved).toEqual([]);
    expect(deck.entries.map((e) => e.card.name)).toEqual([
      "Fire // Ice",
      "Delver of Secrets // Insectile Aberration",
      "Delver of Secrets // Insectile Aberration",
    ]);
    expect(deck.entries[1]!.card.imageNormal).toContain("delver");
  });

  it("fixes small typos and missing accents automatically, and says so", async () => {
    const { client: c } = client();
    const deck = await resolveDeck(parseDecklist("4 Lightening Bolt\n1 Lim-Dul's Vault"), c);
    expect(deck.unresolved).toEqual([]);
    expect(deck.entries[0]).toMatchObject({ correctedFrom: "Lightening Bolt" });
    expect(deck.entries[0]!.card.name).toBe("Lightning Bolt");
    expect(deck.entries[1]!.card.name).toBe("Lim-Dûl's Vault");
  });

  it("returns suggestions for names it can't fix", async () => {
    const { client: c } = client();
    const deck = await resolveDeck(parseDecklist("1 Zzyzx Blargh Quux\n1 Test Card Ninety"), c);
    expect(deck.entries).toHaveLength(0);
    expect(deck.unresolved.map((u) => u.line.name)).toEqual(["Zzyzx Blargh Quux", "Test Card Ninety"]);
    expect(deck.unresolved[1]!.suggestions.length).toBeGreaterThan(0);
  });

  it("skips maybeboard cards unless asked", async () => {
    const { client: c } = client();
    const parsed = parseDecklist("1 Sol Ring\n\nMaybeboard\n1 Exploration");
    expect((await resolveDeck(parsed, c)).entries.map((e) => e.card.name)).toEqual(["Sol Ring"]);
    expect((await resolveDeck(parsed, c, { includeMaybeboard: true })).entries).toHaveLength(2);
  });

  it("uses the cache on a second import", async () => {
    const { fake, client: c } = client();
    const cache = new MemoryCardCache();
    await resolveDeck(parseDecklist("1 Sol Ring\n1 Arcane Signet"), c, { cache });
    const before = fake.requests.length;
    const again = await resolveDeck(parseDecklist("1 Sol Ring\n1 Arcane Signet"), c, { cache });
    expect(again.entries).toHaveLength(2);
    expect(fake.requests.length).toBe(before);
  });

  it("retries after Scryfall asks it to slow down", async () => {
    const { client: c } = client(createFakeScryfall({ failFirstWith429: true }));
    const deck = await resolveDeck(parseDecklist("1 Sol Ring"), c);
    expect(deck.entries).toHaveLength(1);
  });

  it("spaces requests out to respect the rate limit", async () => {
    const fake = createFakeScryfall();
    const waits: number[] = [];
    const c = new ScryfallClient({
      fetch: fake.fetch,
      minIntervalMs: 100,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    await resolveDeck(parseDecklist("1 Zzyzx Blargh Quux"), c);
    expect(fake.requests.length).toBeGreaterThan(1);
    expect(waits.length).toBeGreaterThan(0);
  });
});
