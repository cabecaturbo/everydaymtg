"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { DeckFormat } from "@everyday/decklist";
import { deckCardCount, useDecks } from "@/lib/decks";
import { useSettings } from "@/lib/settings";
import { newTableCode, normalizeTableCode } from "@/lib/tableCode";

const FORMATS: Array<{ id: DeckFormat; label: string; detail: string }> = [
  { id: "commander", label: "Commander", detail: "40 life, 2–4 players" },
  { id: "modern", label: "Modern", detail: "20 life, 1v1" },
  { id: "standard", label: "Standard", detail: "20 life, 1v1" },
];

const LAST_DECK_KEY = "everyday-mtg-last-deck";

export function TableLauncher() {
  const router = useRouter();
  const decks = useDecks();
  const playerName = useSettings((s) => s.playerName);
  const setSettings = useSettings((s) => s.set);
  const [format, setFormat] = useState<DeckFormat>("commander");
  const [deckId, setDeckId] = useState<string>("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const forFormat = decks.filter((d) => d.format === format);

  // Arriving from an invite without a deck: keep the code they were joining.
  useEffect(() => {
    const join = new URLSearchParams(window.location.search).get("join");
    if (join) setCode(join);
  }, []);

  useEffect(() => {
    if (forFormat.some((d) => d.id === deckId)) return;
    const remembered = typeof window === "undefined" ? null : localStorage.getItem(LAST_DECK_KEY);
    setDeckId(forFormat.find((d) => d.id === remembered)?.id ?? forFormat[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, decks.length]);

  function go(tableCode: string) {
    if (deckId) localStorage.setItem(LAST_DECK_KEY, deckId);
    const params = new URLSearchParams({ format });
    if (deckId) params.set("deck", deckId);
    router.push(`/play/${tableCode}?${params}`);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section aria-labelledby="start-heading" className="space-y-5 rounded-2xl bg-black/25 p-5 shadow-inset">
        <h2 id="start-heading" className="text-xl font-extrabold">
          Start a table
        </h2>

        <div className="space-y-1.5">
          <label htmlFor="player-name" className="label">
            Your name at the table
          </label>
          <input
            id="player-name"
            className="field max-w-xs"
            value={playerName}
            placeholder="What your friends call you"
            maxLength={24}
            onChange={(e) => setSettings({ playerName: e.target.value })}
          />
        </div>

        <fieldset className="space-y-1.5">
          <legend className="label">Format</legend>
          <div className="grid grid-cols-3 gap-2">
            {FORMATS.map((f) => (
              <label
                key={f.id}
                className={`cursor-pointer rounded-xl border px-3 py-2 transition-colors ${
                  format === f.id ? "border-parchment/70 bg-parchment/10" : "border-parchment/15 hover:border-parchment/35"
                }`}
              >
                <input type="radio" name="format" value={f.id} checked={format === f.id} onChange={() => setFormat(f.id)} className="sr-only" />
                <span className="block text-sm font-bold sm:text-base">{f.label}</span>
                <span className="block text-xs text-parchment-dim">{f.detail}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="deck" className="label">
            Deck
          </label>
          {forFormat.length > 0 ? (
            <select id="deck" className="field" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
              {forFormat.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({deckCardCount(d)} cards{d.legal ? "" : ", has problems"})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-parchment-dim">
              No {FORMATS.find((f) => f.id === format)!.label} decks yet.{" "}
              <Link href="/decks" className="text-parchment underline underline-offset-4">
                Import one
              </Link>{" "}
              (paste a list or an Archidekt link) and it shows up here.
            </p>
          )}
        </div>

        <button className="btn-brass" disabled={!deckId} onClick={() => go(newTableCode())}>
          Start a table
        </button>
      </section>

      <div className="space-y-4">
        <section aria-labelledby="join-heading" className="space-y-3 rounded-2xl bg-black/25 p-5 shadow-inset">
          <h2 id="join-heading" className="text-xl font-extrabold">
            Join a friend
          </h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const normalized = normalizeTableCode(code);
              if (!normalized) {
                setCodeError("Table codes are three words, like amber-goblin-tide.");
                return;
              }
              setCodeError(null);
              go(normalized);
            }}
          >
            <label htmlFor="table-code" className="sr-only">
              Table code
            </label>
            <input
              id="table-code"
              className="field"
              placeholder="amber-goblin-tide"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <button className="btn-quiet" type="submit">
              Join
            </button>
          </form>
          {codeError && <p className="text-sm text-brass">{codeError}</p>}
        </section>

        <section aria-labelledby="demo-heading" className="space-y-3 rounded-2xl border border-parchment/15 p-5">
          <h2 id="demo-heading" className="text-xl font-extrabold">
            Try the practice table
          </h2>
          <p className="text-sm text-parchment-dim">
            A scripted table in your browser, with simple demo cards, so you can feel the turn flow before your friends
            show up.
          </p>
          <div className="flex gap-2">
            {[2, 3, 4].map((n) => (
              <Link key={n} href={`/play/demo?players=${n}`} className="btn-ghost">
                {n} players
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
