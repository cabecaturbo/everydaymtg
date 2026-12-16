import { describe, expect, it } from "vitest";
import { parseCardLine, parseDecklist } from "../src/parse";

const byName = (deck: ReturnType<typeof parseDecklist>, name: string) => deck.lines.find((l) => l.name === name);

describe("single lines", () => {
  it.each([
    ["4 Lightning Bolt", 4, "Lightning Bolt"],
    ["4x Lightning Bolt", 4, "Lightning Bolt"],
    ["4 x Lightning Bolt", 4, "Lightning Bolt"],
    ["x4 Lightning Bolt", 4, "Lightning Bolt"],
    ["4\tLightning Bolt", 4, "Lightning Bolt"],
    ["Lightning Bolt", 1, "Lightning Bolt"],
    ["1 1996 World Champion", 1, "1996 World Champion"],
    ["1996 World Champion", 1, "1996 World Champion"],
  ])("reads %j", (input, quantity, name) => {
    const result = parseCardLine(input);
    expect(result?.line.quantity).toBe(quantity);
    expect(result?.line.name).toBe(name);
  });

  it("reads Arena and Moxfield printings", () => {
    expect(parseCardLine("1 Sol Ring (CMM) 400")?.line).toMatchObject({ name: "Sol Ring", set: "cmm", collectorNumber: "400" });
    expect(parseCardLine("1 Sol Ring (SLD) 1604★")?.line).toMatchObject({ set: "sld", collectorNumber: "1604★" });
    expect(parseCardLine("1 Mox Amber (PLST) DOM-224")?.line).toMatchObject({ set: "plst", collectorNumber: "DOM-224" });
    expect(parseCardLine("1 Sol Ring (CMM)")?.line).toMatchObject({ set: "cmm", collectorNumber: undefined });
  });

  it("reads foil marks without keeping them in the name", () => {
    expect(parseCardLine("1 Sol Ring (CMM) 400 *F*")?.line).toMatchObject({ name: "Sol Ring", foil: true, set: "cmm" });
    expect(parseCardLine("1 Sol Ring *E*")?.line).toMatchObject({ name: "Sol Ring", foil: true });
  });

  it("reads Archidekt categories and tags", () => {
    const line = parseCardLine("1x Trazyn the Infinite (40k) 65 [Commander{top}] ^Have,#37d67a^")?.line;
    expect(line).toMatchObject({ name: "Trazyn the Infinite", set: "40k", collectorNumber: "65", markedCommander: true });
    expect(line?.tags).toContain("Commander");
    expect(line?.tags).toContain("Have");
    const ramp = parseCardLine("1x Sol Ring (cmm) 400 [Ramp,Artifact]")?.line;
    expect(ramp).toMatchObject({ name: "Sol Ring", set: "cmm", collectorNumber: "400" });
    expect(ramp?.tags).toEqual(["Ramp", "Artifact"]);
    expect(parseCardLine("1x Exploration [Maybeboard{noDeck}{noPrice}]")?.line.section).toBe("maybeboard");
  });

  it("reads TappedOut and Deckstats commander marks", () => {
    expect(parseCardLine("1x Atraxa, Praetors' Voice *CMDR*")?.line).toMatchObject({
      name: "Atraxa, Praetors' Voice",
      markedCommander: true,
    });
    expect(parseCardLine("1 Trazyn the Infinite # !Commander")?.line).toMatchObject({
      name: "Trazyn the Infinite",
      markedCommander: true,
    });
  });

  it("reads MTGO and MWS sideboard and set prefixes", () => {
    expect(parseCardLine("SB: 2 Duress")?.line).toMatchObject({ quantity: 2, name: "Duress", section: "sideboard" });
    expect(parseCardLine("SB: 1 [M20] Duress")?.line).toMatchObject({ name: "Duress", set: "m20", section: "sideboard" });
    expect(parseCardLine("1 Sol Ring [CMM]")?.line).toMatchObject({ name: "Sol Ring", set: "cmm" });
  });

  it("cleans split cards, curly quotes and old ligatures", () => {
    expect(parseCardLine("1 Fire/Ice")?.line.name).toBe("Fire // Ice");
    expect(parseCardLine("1 Fire//Ice")?.line.name).toBe("Fire // Ice");
    expect(parseCardLine("1 Atraxa, Praetors’ Voice")?.line.name).toBe("Atraxa, Praetors' Voice");
    expect(parseCardLine("1 Æther Vial")?.line.name).toBe("Aether Vial");
    expect(parseCardLine("1 Delver of Secrets // Insectile Aberration (ISD) 51")?.line).toMatchObject({
      name: "Delver of Secrets // Insectile Aberration",
      set: "isd",
    });
  });

  it("refuses lines with no card name", () => {
    expect(parseCardLine("4")).toBeNull();
    expect(parseCardLine("---")).toBeNull();
  });
});

describe("whole lists", () => {
  it("reads an Arena export with sections and an About block", () => {
    const deck = parseDecklist(`About
Name Mono-Black Trazyn

Commander
1 Trazyn the Infinite (40K) 65

Deck
1 Sol Ring (CMM) 400
1 Arcane Signet (CMM) 369
30 Swamp (FDN) 274

Sideboard
1 Duress (M20) 96`);
    expect(deck.name).toBe("Mono-Black Trazyn");
    expect(deck.detectedFormat).toBe("arena");
    expect(byName(deck, "Trazyn the Infinite")?.section).toBe("commander");
    expect(byName(deck, "Swamp")).toMatchObject({ quantity: 30, section: "main", set: "fdn" });
    expect(byName(deck, "Duress")?.section).toBe("sideboard");
    expect(deck.issues).toEqual([]);
  });

  it("splits an MTGO .txt export on the blank line", () => {
    const main = Array.from({ length: 15 }, (_, i) => `4 Test Card ${i + 1}`).join("\n");
    const deck = parseDecklist(`${main}\n\n3 Duress\n2 Counterspell`);
    expect(deck.sideboardFromBlankLine).toBe(true);
    expect(byName(deck, "Duress")?.section).toBe("sideboard");
    expect(byName(deck, "Test Card 1")?.section).toBe("main");
  });

  it("doesn't split on blank lines when the list has type headers", () => {
    const deck = parseDecklist(`Creatures (40)
40 Test Card 1

Lands (12)
12 Island`);
    expect(deck.sideboardFromBlankLine).toBeFalsy();
    expect(byName(deck, "Island")?.section).toBe("main");
  });

  it("doesn't split a list into sideboard when there are three blank-line groups", () => {
    const deck = parseDecklist(`20 Test Card 1\n\n20 Test Card 2\n\n12 Island`);
    expect(deck.lines.every((l) => l.section === "main")).toBe(true);
  });

  it("reads Moxfield plain text with a SIDEBOARD: header", () => {
    const deck = parseDecklist(`4 Lightning Bolt (2XM) 129
56 Mountain

SIDEBOARD:
2 Duress (M20) 96 *F*`);
    expect(byName(deck, "Duress")).toMatchObject({ section: "sideboard", foil: true });
  });

  it("reads headers written as comments or with counts", () => {
    const deck = parseDecklist(`// Commander
1 Atraxa, Praetors' Voice
// Mainboard (99)
1 Sol Ring
# Maybeboard
1 Exploration`);
    expect(byName(deck, "Atraxa, Praetors' Voice")?.section).toBe("commander");
    expect(byName(deck, "Sol Ring")?.section).toBe("main");
    expect(byName(deck, "Exploration")?.section).toBe("maybeboard");
  });

  it("skips token sections", () => {
    const deck = parseDecklist(`1 Sol Ring\n\nTokens\n1 Treasure\n\nSideboard\n1 Duress`);
    expect(byName(deck, "Treasure")).toBeUndefined();
    expect(byName(deck, "Duress")?.section).toBe("sideboard");
  });

  it("reports unreadable lines with their line number", () => {
    const deck = parseDecklist(`1 Sol Ring\n4\n1 Arcane Signet`);
    expect(deck.lines).toHaveLength(2);
    expect(deck.issues).toEqual([{ lineNumber: 2, raw: "4", message: expect.any(String) }]);
  });

  it("reads the Naya Desert list from the earlier chat (100 cards, commander first)", () => {
    const list = `1 Hazezon, Shaper of Sand
1 Sol Ring
1 Arcane Signet
1 Rampant Growth
4 Forest
2 Mountain
3 Plains`;
    const deck = parseDecklist(list);
    expect(deck.lines[0]).toMatchObject({ name: "Hazezon, Shaper of Sand", section: "main", quantity: 1 });
    expect(deck.lines.reduce((s, l) => s + l.quantity, 0)).toBe(13);
  });

  it("handles Windows line endings and a byte-order mark", () => {
    const deck = parseDecklist("﻿1 Sol Ring\r\n1 Arcane Signet\r\n");
    expect(deck.lines.map((l) => l.name)).toEqual(["Sol Ring", "Arcane Signet"]);
  });
});

describe("other file formats", () => {
  it("reads MTGO .dek XML", () => {
    const deck = parseDecklist(`<?xml version="1.0" encoding="utf-8"?>
<Deck xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <NetDeckID>0</NetDeckID>
  <Cards CatID="1" Quantity="4" Sideboard="false" Name="Lightning Bolt" Annotation="0" />
  <Cards CatID="2" Quantity="2" Sideboard="true" Name="Duress" Annotation="0" />
  <Cards CatID="3" Quantity="1" Sideboard="false" Name="Lim-D&#251;l&apos;s Vault" />
</Deck>`);
    expect(deck.detectedFormat).toBe("mtgo-dek");
    expect(byName(deck, "Lightning Bolt")).toMatchObject({ quantity: 4, section: "main" });
    expect(byName(deck, "Duress")).toMatchObject({ quantity: 2, section: "sideboard" });
  });

  it("reads a Moxfield CSV export", () => {
    const deck = parseDecklist(`"Count","Tradelist Count","Name","Edition","Condition","Language","Foil","Tags","Last Modified","Collector Number"
"1","0","Sol Ring","cmm","Near Mint","English","","","2026-01-01","400"
"1","0","Atraxa, Praetors' Voice","2xm","Near Mint","English","foil","","2026-01-01","190"`);
    expect(deck.detectedFormat).toBe("csv");
    expect(byName(deck, "Sol Ring")).toMatchObject({ set: "cmm", collectorNumber: "400" });
    expect(byName(deck, "Atraxa, Praetors' Voice")).toMatchObject({ foil: true, set: "2xm" });
  });

  it("reads a CSV with a board column", () => {
    const deck = parseDecklist(`Quantity,Name,Board
1,Trazyn the Infinite,Commanders
1,Sol Ring,Mainboard
1,Duress,Sideboard`);
    expect(byName(deck, "Trazyn the Infinite")).toMatchObject({ section: "commander", markedCommander: true });
    expect(byName(deck, "Duress")?.section).toBe("sideboard");
  });
});
