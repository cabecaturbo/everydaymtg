"use client";

import type { Format } from "@everyday/protocol";
import Link from "next/link";
import { useCallback, useState } from "react";
import { GameTable } from "@/components/game/GameTable";
import { toSubmission, useDecks } from "@/lib/decks";
import { WebSocketTransport } from "@/lib/game/websocketTransport";
import { useSettings } from "@/lib/settings";

/** `npm run dev` starts the table server on 8787, so local play needs no settings. */
const SERVER =
  process.env.NEXT_PUBLIC_TABLE_SERVER_URL || (process.env.NODE_ENV === "development" ? "ws://127.0.0.1:8787" : "");

const CLIENT_ID_KEY = "everyday-mtg-client-id";

/** A random id kept in this browser, so a dropped connection takes back the same seat. */
function clientId() {
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

export function LiveTable({ code, deckId, format }: { code: string; deckId?: string; format?: Format }) {
  const decks = useDecks();
  const playerName = useSettings((s) => s.playerName);
  const deck = decks.find((d) => d.id === deckId);

  const create = useCallback(
    () =>
      new WebSocketTransport(`${SERVER.replace(/\/$/, "")}/tables/${encodeURIComponent(code)}`, {
        type: "join",
        tableCode: code,
        playerName: playerName.trim(),
        clientId: clientId(),
        format: format ?? deck?.format,
        deck: deck ? toSubmission(deck) : undefined,
      }),
    // Rebuilt only when these change, which happens once: after saved decks and
    // settings load in the browser (the first render can't see them yet).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [code, deck?.id, playerName.trim().length > 0],
  );

  if (!SERVER) return <NotConnected code={code} />;
  if (!deck) return <PickDeck code={code} />;
  if (!playerName.trim()) return <AskName code={code} />;
  return <GameTable createTransport={create} label={`Table ${code}`} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="walnut flex min-h-dvh items-center justify-center p-6">
      <div className="felt w-full max-w-lg space-y-5 rounded-3xl border border-black/40 p-8 shadow-lift">{children}</div>
    </main>
  );
}

function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="flex w-full items-center justify-between rounded-xl bg-black/30 px-4 py-3 text-left"
      onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}/play/${code}`).then(() => setCopied(true));
      }}
    >
      <span className="font-display text-2xl font-extrabold display-condensed">{code}</span>
      <span className="text-sm text-parchment-dim">{copied ? "Link copied" : "Copy invite link"}</span>
    </button>
  );
}

function NotConnected({ code }: { code: string }) {
  return (
    <Shell>
      <h1 className="font-display text-3xl font-extrabold display-condensed">This site has no table server yet</h1>
      <p className="text-parchment-dim">
        Games with friends run on the table server. Once it&apos;s online, set{" "}
        <code className="rounded bg-black/30 px-1">NEXT_PUBLIC_TABLE_SERVER_URL</code> to its address and this table
        opens for everyone with the code.
      </p>
      <CodeChip code={code} />
      <div className="flex flex-wrap gap-2">
        <Link href="/play/demo" className="btn-brass">
          Open the practice table
        </Link>
        <Link href="/" className="btn-ghost">
          Back
        </Link>
      </div>
    </Shell>
  );
}

function AskName({ code }: { code: string }) {
  const set = useSettings((s) => s.set);
  const [name, setName] = useState("");
  return (
    <Shell>
      <h1 className="font-display text-3xl font-extrabold display-condensed">What should the table call you?</h1>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) set({ playerName: name.trim().slice(0, 24) });
        }}
      >
        <label htmlFor="ask-name" className="label">
          Your name at table {code}
        </label>
        <input id="ask-name" className="field" value={name} maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} />
        <button className="btn-brass" type="submit" disabled={!name.trim()}>
          Sit down
        </button>
      </form>
    </Shell>
  );
}

function PickDeck({ code }: { code: string }) {
  return (
    <Shell>
      <h1 className="font-display text-3xl font-extrabold display-condensed">Pick a deck to sit down</h1>
      <p className="text-parchment-dim">You&apos;re joining table {code}. Choose the deck you&apos;re bringing first.</p>
      <div className="flex flex-wrap gap-2">
        <Link href={`/?join=${encodeURIComponent(code)}`} className="btn-brass">
          Choose a deck
        </Link>
        <Link href="/decks" className="btn-ghost">
          Import a deck
        </Link>
      </div>
    </Shell>
  );
}
