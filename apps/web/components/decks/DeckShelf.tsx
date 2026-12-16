"use client";

import { deckCardCount, deleteDeck, useDecks } from "@/lib/decks";

export function DeckShelf({ compact = false }: { compact?: boolean }) {
  const decks = useDecks();
  if (decks.length === 0) {
    return <p className="text-sm text-parchment-dim">No decks yet. Import one and it's saved here.</p>;
  }
  return (
    <ul className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
      {decks.map((deck) => {
        const lead = deck.cards.find((c) => c.section === "commander")?.card ?? deck.cards[0]?.card;
        return (
          <li key={deck.id} className="group relative overflow-hidden rounded-xl border border-black/30 bg-walnut-deep">
            {lead?.imageArtCrop && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lead.imageArtCrop} alt="" className="h-24 w-full object-cover opacity-80 transition-opacity group-hover:opacity-100" onError={(e) => (e.currentTarget.style.display = "none")} />
            )}
            <div className="p-3">
              <p className="truncate font-display text-lg font-bold display-condensed">{deck.name}</p>
              <p className="text-xs text-parchment-dim">
                {deckCardCount(deck)} cards, {deck.format[0]!.toUpperCase() + deck.format.slice(1)}
                {deck.legal ? "" : ", needs fixes"}
              </p>
              {lead?.imageArtCrop && <p className="mt-1 text-[0.65rem] text-parchment-faint">Art by {lead.artist}</p>}
            </div>
            {!compact && (
              <button
                onClick={() => deleteDeck(deck.id)}
                className="absolute right-2 top-2 rounded-md bg-black/50 px-2 py-1 text-xs text-parchment opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
              >
                Delete
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
