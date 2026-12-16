"use client";

import {
  applyCommanders,
  canBeCommander,
  checkLegality,
  importDeck,
  type DeckFormat,
  type ImportResult,
  type ResolvedDeck,
  type ResolvedEntry,
} from "@everyday/decklist";
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { saveDeck } from "@/lib/decks";
import { cardCache, scryfall } from "@/lib/scryfall";
import { CardFace } from "../ui/CardFace";
import { ManaCost } from "../ui/ManaCost";

type Ok = Extract<ImportResult, { ok: true }>;

const FORMATS: Array<{ id: DeckFormat | "auto"; label: string }> = [
  { id: "auto", label: "Detect" },
  { id: "commander", label: "Commander" },
  { id: "modern", label: "Modern" },
  { id: "standard", label: "Standard" },
];

const TYPE_ORDER = ["Commander", "Creatures", "Planeswalkers", "Instants", "Sorceries", "Artifacts", "Enchantments", "Battles", "Lands", "Sideboard"];

export function DeckImporter() {
  const [input, setInput] = useState("");
  const [format, setFormat] = useState<DeckFormat | "auto">("auto");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Ok | null>(null);
  const [deck, setDeck] = useState<ResolvedDeck | null>(null);
  const [name, setName] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [hover, setHover] = useState<ResolvedEntry | null>(null);

  async function runImport(text = input) {
    setBusy(true);
    setError(null);
    setSavedId(null);
    setProgress(null);
    const outcome = await importDeck(text, {
      client: scryfall(),
      cache: cardCache(),
      format: format === "auto" ? undefined : format,
      fetchArchidekt: async (id) => {
        const r = await fetch(`/api/archidekt/${id}`);
        if (!r.ok) throw new Error("archidekt");
        return r.json();
      },
      onProgress: (done, total) => setProgress({ done, total }),
    });
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.message);
      setResult(null);
      setDeck(null);
      return;
    }
    setResult(outcome);
    setDeck(outcome.deck);
    setName(outcome.deck.name ?? outcome.commander.commanders[0] ?? "New deck");
  }

  const legality = useMemo(() => (deck && result ? checkLegality(deck, result.format) : null), [deck, result]);
  const commanders = deck?.entries.filter((e) => e.section === "commander") ?? [];
  const candidates = useMemo(() => {
    if (!deck) return [];
    const seen = new Set<string>();
    return deck.entries.filter((e) => canBeCommander(e.card) && !seen.has(e.card.name) && seen.add(e.card.name));
  }, [deck]);

  function chooseCommander(cardName: string) {
    if (!deck) return;
    setDeck(applyCommanders(deck, cardName ? [cardName] : []));
  }

  function applySuggestion(lineNumber: number, quantity: number, suggestion: string) {
    if (result?.source === "archidekt") return;
    const lines = input.split(/\r?\n/);
    lines[lineNumber - 1] = `${quantity} ${suggestion}`;
    const next = lines.join("\n");
    setInput(next);
    void runImport(next);
  }

  function save() {
    if (!deck || !result || !legality) return;
    const saved = saveDeck({
      id: savedId ?? undefined,
      name: name.trim() || "New deck",
      format: result.format,
      commanders: commanders.map((c) => c.card.name),
      cards: deck.entries.map((e) => ({ quantity: e.quantity, section: e.section, card: e.card })),
      legal: legality.legal,
      problems: legality.problems,
      source: result.source,
    });
    setSavedId(saved.id);
  }

  const groups = useMemo(() => (deck ? groupByType(deck.entries) : []), [deck]);
  const total = deck?.entries.filter((e) => e.section !== "sideboard" && e.section !== "maybeboard").reduce((s, e) => s + e.quantity, 0) ?? 0;
  const corrected = deck?.entries.filter((e) => e.correctedFrom) ?? [];
  const fallbacks = deck?.entries.filter((e) => e.printingFallback) ?? [];
  const lead = commanders[0]?.card ?? deck?.entries[0]?.card;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <section aria-labelledby="import-heading" className="space-y-4">
        <div>
          <h2 id="import-heading" className="text-2xl font-extrabold">
            Import a deck
          </h2>
          <p className="mt-1 text-sm text-parchment-dim">
            Paste a list from Moxfield, Moxgate, Arena, MTGO or anywhere else, or an Archidekt link.
          </p>
        </div>

        <div role="radiogroup" aria-label="Format" className="inline-flex rounded-lg bg-walnut-deep p-1">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={format === f.id}
              onClick={() => setFormat(f.id)}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                format === f.id ? "bg-parchment text-walnut-deep" : "text-parchment-dim hover:text-parchment"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <label className="block">
          <span className="sr-only">Decklist or link</span>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={14}
            spellCheck={false}
            placeholder={"1 Trazyn the Infinite\n1 Sol Ring\n1 Arcane Signet\n…\n\nor https://archidekt.com/decks/123456"}
            className="field font-mono text-sm leading-relaxed"
          />
        </label>

        <div className="flex items-center gap-3">
          <button className="btn-brass" onClick={() => void runImport()} disabled={busy || !input.trim()}>
            {busy ? "Looking up cards" : "Import deck"}
          </button>
          {busy && progress && (
            <span className="text-sm text-parchment-dim" aria-live="polite">
              {progress.done} of {progress.total} lines found
            </span>
          )}
        </div>

        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <details className="rounded-lg bg-walnut-deep/60 p-3 text-sm text-parchment-dim">
          <summary className="cursor-pointer text-parchment">Formats it reads</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Plain lists: 4 Lightning Bolt, 4x Lightning Bolt</li>
            <li>Arena and Moxfield: 1 Sol Ring (CMM) 400, with Commander, Deck and Sideboard sections</li>
            <li>MTGO text (sideboard after a blank line), MTGO .dek files and CSV exports</li>
            <li>Archidekt, TappedOut and Deckstats commander marks</li>
            <li>Typos are fixed when the match is clear; anything else asks you</li>
          </ul>
        </details>
      </section>

      <section aria-live="polite" className="min-h-[24rem]">
        {!deck && !busy && (
          <div className="felt flex h-full min-h-[24rem] flex-col items-center justify-center rounded-2xl border border-black/30 p-8 text-center">
            <p className="max-w-sm text-parchment-dim">Your imported deck shows up here, with anything that needs a look marked at the top.</p>
          </div>
        )}

        {deck && result && legality && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
            <div className="felt relative overflow-hidden rounded-2xl border border-black/30">
              {lead?.imageArtCrop && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={lead.imageArtCrop} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" onError={(e) => (e.currentTarget.style.display = "none")} />
                  <span className="absolute bottom-2 right-3 text-[0.65rem] text-parchment/80">
                    Art by {lead.artist ?? "unknown artist"}, © Wizards of the Coast
                  </span>
                </>
              )}
              <div className="relative flex flex-wrap items-end justify-between gap-4 p-6">
                <div className="min-w-0 flex-1">
                  <label className="label" htmlFor="deck-name">
                    Deck name
                  </label>
                  <input
                    id="deck-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full bg-transparent font-display text-3xl font-extrabold text-parchment display-condensed focus:outline-none"
                  />
                  <p className="mt-1 text-sm text-parchment-dim">
                    {total} cards, {formatLabel(result.format)}
                    {commanders.length > 0 && `, led by ${commanders.map((c) => c.card.name).join(" and ")}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${
                      legality.legal ? "bg-mana-G/25 text-[#9fe0b0]" : "bg-danger/20 text-[#f4a596]"
                    }`}
                  >
                    {legality.legal ? `Legal in ${formatLabel(result.format)}` : `${legality.problems.filter((p) => p.severity === "error").length} to fix`}
                  </span>
                  <button className="btn-brass" onClick={save}>
                    {savedId ? "Saved" : "Save deck"}
                  </button>
                </div>
              </div>
            </div>

            {result.format === "commander" && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-walnut-light/50 p-4">
                <label htmlFor="commander" className="text-sm font-bold">
                  Commander
                </label>
                <select
                  id="commander"
                  className="field max-w-xs py-1.5"
                  value={commanders[0]?.card.name ?? ""}
                  onChange={(e) => chooseCommander(e.target.value)}
                >
                  <option value="">Choose…</option>
                  {candidates.map((c) => (
                    <option key={c.card.name} value={c.card.name}>
                      {c.card.name}
                    </option>
                  ))}
                </select>
                {result.commander.reason && commanders.length > 0 && (
                  <span className="text-sm text-parchment-dim">{result.commander.reason}</span>
                )}
              </div>
            )}

            <Notices
              unresolved={deck.unresolved}
              issues={deck.issues}
              corrected={corrected}
              fallbacks={fallbacks.length}
              problems={legality.problems}
              onSuggestion={applySuggestion}
              canEditText={result.source !== "archidekt"}
            />

            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_12rem]">
              <div className="columns-1 gap-6 md:columns-2">
                {groups.map(([label, entries]) => (
                  <div key={label} className="mb-5 break-inside-avoid">
                    <h3 className="mb-1.5 text-sm font-bold text-parchment-dim">
                      {label} <span className="font-normal">({entries.reduce((s, e) => s + e.quantity, 0)})</span>
                    </h3>
                    <ul className="space-y-0.5">
                      {entries.map((e, i) => (
                        <li key={`${e.card.id}-${i}`}>
                          <button
                            onMouseEnter={() => setHover(e)}
                            onFocus={() => setHover(e)}
                            className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left text-sm hover:bg-parchment/5"
                          >
                            <span className="truncate">
                              <span className="mr-2 tabular-nums text-parchment-faint">{e.quantity}</span>
                              {e.card.name}
                            </span>
                            <ManaCost cost={e.card.manaCost} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block">
                <div className="sticky top-20">
                  {hover ? (
                    <CardFace
                      name={hover.card.name}
                      imageUrl={hover.card.imageNormal}
                      manaCost={hover.card.manaCost}
                      typeLine={hover.card.typeLine}
                      oracleText={hover.card.oracleText}
                      power={hover.card.power}
                      toughness={hover.card.toughness}
                    />
                  ) : (
                    <p className="text-sm text-parchment-faint">Point at a card to see it.</p>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </section>
    </div>
  );
}

function Notices({
  unresolved,
  issues,
  corrected,
  fallbacks,
  problems,
  onSuggestion,
  canEditText,
}: {
  unresolved: ResolvedDeck["unresolved"];
  issues: ResolvedDeck["issues"];
  corrected: ResolvedEntry[];
  fallbacks: number;
  problems: ReturnType<typeof checkLegality>["problems"];
  onSuggestion: (lineNumber: number, quantity: number, suggestion: string) => void;
  canEditText: boolean;
}) {
  if (!unresolved.length && !issues.length && !corrected.length && !fallbacks && !problems.length) return null;
  return (
    <div className="space-y-2">
      {unresolved.map((u) => (
        <div key={u.line.lineNumber} className="rounded-lg border border-brass/40 bg-brass/10 p-3 text-sm">
          <p>
            Line {u.line.lineNumber}: no card called <strong>{u.line.name}</strong>.
            {u.suggestions.length > 0 && canEditText ? " Did you mean:" : ""}
          </p>
          {canEditText && u.suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {u.suggestions.map((s) => (
                <button key={s} className="btn-quiet py-1" onClick={() => onSuggestion(u.line.lineNumber, u.line.quantity, s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      {issues.map((i) => (
        <p key={i.lineNumber} className="rounded-lg bg-walnut-light/50 p-3 text-sm text-parchment-dim">
          Line {i.lineNumber} was skipped: <code className="text-parchment">{i.raw.trim()}</code>
        </p>
      ))}
      {corrected.length > 0 && (
        <p className="rounded-lg bg-walnut-light/50 p-3 text-sm text-parchment-dim">
          Fixed {corrected.length === 1 ? "a spelling" : `${corrected.length} spellings`}:{" "}
          {corrected.map((c) => `${c.correctedFrom} → ${c.card.name}`).join(", ")}.
        </p>
      )}
      {fallbacks > 0 && (
        <p className="rounded-lg bg-walnut-light/50 p-3 text-sm text-parchment-dim">
          {fallbacks === 1 ? "One printing wasn't found" : `${fallbacks} printings weren't found`}, so the newest version is used instead.
        </p>
      )}
      {problems.map((p, i) => (
        <div
          key={i}
          className={`rounded-lg p-3 text-sm ${p.severity === "error" ? "border border-danger/40 bg-danger/10" : "bg-walnut-light/50 text-parchment-dim"}`}
        >
          {p.message}
          {p.cardNames && p.cardNames.length > 0 && <span className="text-parchment-dim"> {p.cardNames.slice(0, 8).join(", ")}{p.cardNames.length > 8 ? "…" : ""}</span>}
        </div>
      ))}
    </div>
  );
}

function groupByType(entries: ResolvedEntry[]): Array<[string, ResolvedEntry[]]> {
  const map = new Map<string, ResolvedEntry[]>();
  for (const e of entries) {
    if (e.section === "maybeboard") continue;
    const label = e.section === "commander" ? "Commander" : e.section === "sideboard" ? "Sideboard" : primaryType(e.card.typeLine);
    map.set(label, [...(map.get(label) ?? []), e]);
  }
  return [...map.entries()].sort((a, b) => TYPE_ORDER.indexOf(a[0]) - TYPE_ORDER.indexOf(b[0]));
}

function primaryType(typeLine: string): string {
  const t = typeLine.split("//")[0]!.toLowerCase();
  if (t.includes("creature")) return "Creatures";
  if (t.includes("planeswalker")) return "Planeswalkers";
  if (t.includes("land")) return "Lands";
  if (t.includes("instant")) return "Instants";
  if (t.includes("sorcery")) return "Sorceries";
  if (t.includes("artifact")) return "Artifacts";
  if (t.includes("enchantment")) return "Enchantments";
  if (t.includes("battle")) return "Battles";
  return "Creatures";
}

function formatLabel(format: DeckFormat) {
  return format === "commander" ? "Commander" : format === "modern" ? "Modern" : "Standard";
}
