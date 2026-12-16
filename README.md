# Everyday MTG

A private table for playing Magic: The Gathering with your friends in the browser.
Commander, Modern and Standard. Import any decklist, connect your own Spotify, and
play Mana Dash while you wait for your turn.

Built to fix what makes other browser tables tiring: every prompt says what it wants
and why, it's always obvious when it's your turn, and the game doesn't stop to ask
you things it can answer itself.

## What works today

| Part | State |
| --- | --- |
| **Deck import**: paste from Moxfield, Archidekt, MTGA, MTGO, Deckstats, CSV or `.dek`, or drop an Archidekt link. Fixes typos, finds commanders, checks legality, and remembers your decks. | Done, 56 tests |
| **The table**: turn coach, step rail, "Your turn" moment, smart stops, keyboard shortcuts, card preview, log and chat | Done, running on a practice table in your browser |
| **Music**: Connect Spotify (your own account), or share a SoundCloud link the whole table hears in sync | Done; Spotify needs your app ID (below) |
| **Mana Dash**: pixel runner with high scores, pauses itself when it's your move | Done |
| **Table server**: table codes, lobby, ready-up, reconnects, chat, shared music | Done, 24 tests |
| **Rules engine** (XMage), so real games can start | **Next step.** The connection is built and tested; XMage itself still has to be wired in. See [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md). |

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install
npm run dev
```

Open **http://127.0.0.1:3000** (use `127.0.0.1` rather than `localhost`: Spotify only
accepts that spelling for sign-in on your own computer).

`npm run dev` starts both the web app and the table server. Then:

- **Decks**: paste a list and press Import.
- **Practice table**: try the turn flow against a scripted table with simple cards.
- **Start a table**: makes a code like `amber-goblin-tide` for friends to join. The
  lobby, chat and music work now; starting the game waits on the rules engine.

## Connect Spotify (5 minutes, once)

Each player signs in with their own Spotify; nothing is shared between accounts.

1. Go to the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and
   create an app. (Spotify requires the app's owner to have Premium.)
2. Add the redirect URI `http://127.0.0.1:3000/callback/spotify`. When the site is
   online, add `https://<your-site>/callback/spotify` too.
3. Tick **Web API** and **Web Playback SDK**.
4. Under **User Management**, add the email of each friend's Spotify account
   (up to 5 people while the app is in Development mode).
5. Copy `apps/web/.env.example` to `apps/web/.env.local` and paste the
   **Client ID** into `NEXT_PUBLIC_SPOTIFY_CLIENT_ID`. Restart `npm run dev`.

In the game, open the side panel, choose **Music**, then **Connect Spotify**. With
Premium, music plays right in the tab and quietens while the "Your turn" sound plays.
Without Premium, playlists open in Spotify's embedded player.

SoundCloud needs no setup: paste a track or playlist link and everyone at the table
hears it, in sync.

## Optional: Supabase

Without Supabase, decks and high scores live in your browser. With a free
[Supabase](https://supabase.com) project, decks follow you between devices and
friends share one Mana Dash leaderboard.

1. Create a project, then run `supabase/migrations/0001_init.sql` in its SQL editor
   (or `supabase db push` with the Supabase CLI).
2. Put the project URL and anon key in `apps/web/.env.local`.

## Project layout

```
apps/web               Next.js app: pages, table UI, deck import UI, music, Mana Dash
packages/protocol      Every message between browser, table server and rules engine
packages/decklist      Decklist parsing, Scryfall lookup, commander detection, legality
services/table-server  WebSocket server: tables, lobby, reconnects, chat, music
services/rules-bridge  Java process that will run XMage, one game per process
supabase/migrations    Database schema with row level security
docs/                  Build plan and the rules bridge protocol
```

## Checks

```sh
npm test          # deck import, practice table, table server
npm run typecheck
npm run build     # production build of the web app
```

## Card data and Wizards of the Coast

Card data and images come from [Scryfall](https://scryfall.com). Everyday MTG is
unofficial Fan Content permitted under the Fan Content Policy. Not approved or endorsed
by Wizards. Portions of the materials used are property of Wizards of the Coast.
©Wizards of the Coast LLC. It must stay free to use.
