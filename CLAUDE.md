# Everyday MTG: project brief

A private browser table where a small group of friends plays Magic: The Gathering
(Commander, Modern, Standard). No AI opponents, no ranked ladder, no store. It
exists because Moxgate (moxgate.com) was confusing to play: unclear prompts, slow
rounds, and no clear signal that it was your turn. Every decision here should make
the game easier to follow and faster to play.

## Product rules (from playing Moxgate)

1. **It's always obvious whose turn it is.** One brass "Your turn" sweep and sound when
   your turn starts; nothing else on screen uses that treatment. Brass (#F0B23C) means
   "the game is waiting on you" and nothing else.
2. **Every prompt says what it wants and why**, in a sentence, and shows every part of
   every cost (tap, sacrifice, discard, life), naming any commander that would be lost.
3. **Don't ask what the game can answer.** Skip stops with nothing castable, auto-pick a
   sole legal target (and log it), auto-pay unambiguous mana.
4. **Waiting is pleasant.** Mana Dash, music, chat. They pause or quieten when it's your move.
5. **Deck import just works.** Any common format, typo-tolerant, explains every problem
   with a one-click fix.
6. Plain words everywhere: "Library", not "LIB"; "Won by 21 commander damage from …".

## Architecture

```
browser (apps/web) ⇄ WebSocket ⇄ table server (services/table-server, TS)
                                   ⇄ stdin/stdout JSON lines ⇄ rules bridge (services/rules-bridge, Java + XMage)
```

- `packages/protocol` is the single source of truth for every message. Change it first.
- The **rules bridge** is the only process that sees hidden information. It sends each
  player their own snapshot. The table server routes; it never builds game state.
- The browser treats `TableTransport` as the only way to reach a game. `MockTable`
  (practice table, in-browser) and `WebSocketTransport` both implement it, so the table
  UI is developed and tested against `MockTable`.
- Rules engine: **XMage** (MIT). Fallback if XMage can't be embedded: Forge (GPL-3.0,
  which would make the bridge GPL).

## Commands

```sh
npm run dev        # web on http://127.0.0.1:3000 + table server on ws://127.0.0.1:8787
npm test           # all workspaces (vitest)
npm run typecheck
npm run build
```

Use 127.0.0.1, not localhost: Spotify's redirect rules require it.

## Conventions

- TypeScript strict everywhere. React 19, Next.js App Router, Tailwind 3, zustand,
  framer-motion. Tests with vitest next to the code they cover.
- Design tokens live in `apps/web/tailwind.config.ts` (walnut frame, spruce felt,
  parchment text, brass for "your action", seafoam for opponents, mana colours for
  players). Fonts: Bricolage Grotesque (display), Atkinson Hyperlegible (body),
  Silkscreen (Mana Dash only). Sentence case; no all-caps labels.
- Respect `animationSpeed` (normal / fast / instant) and `prefers-reduced-motion`.
- Copy is short, specific, and in the interface's voice. Errors say what happened and
  what to do.

## Hard rules

- **Scryfall**: ≤10 requests/second (the client spaces them 100 ms apart), retry 429
  with Retry-After, cache at least 24 hours, `/cards/collection` in batches of 75 and
  match results by identifier. Never crop, recolour or cover card images; credit the
  artist wherever `art_crop` is shown.
- **Wizards Fan Content Policy**: free to use, footer notice on every page, no
  Wizards logos, no card-back art.
- **Secrets**: none in the repo. `.env.example` files list every variable; real values
  go in `.env.local` (git-ignored). Spotify uses PKCE, so there is no client secret.
- **Hidden information** never leaves the rules bridge except in the owning player's
  snapshot or in events addressed with `playerIds`.
- Moxfield blocks other sites from reading decks; tell people to use
  Export → Plain Text and paste. Archidekt links go through `/api/archidekt/[id]`.

## Where to pick up

See `docs/BUILD_PLAN.md` for what's done and what's next, with stop points that need
the owner (accounts, hosting, money). The next big build is the XMage rules bridge;
its protocol is in `docs/RULES_BRIDGE.md`.
