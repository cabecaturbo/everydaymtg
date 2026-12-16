# Build plan

Each phase ends with something you can open and use. **Stop points** are places
where the build needs you: an account, a choice that costs money, or a call
only you can make. Everything else can be handed to Claude Code with the
prompt under the phase.

## Done

### 1. Foundation
Monorepo (npm workspaces), strict TypeScript, Next.js app shell, design tokens,
fonts, the shared protocol package.

### 2. Deck import
`packages/decklist` + `/decks`. Reads Moxfield/MTGA/MTGO/Archidekt/Deckstats text,
CSV and `.dek`; Archidekt links through a small server route; Moxfield links get
a "use Export → Plain Text" explanation, because Moxfield blocks other sites.
Looks cards up on Scryfall in batches of 75, fixes typos (and says so), offers
one-click suggestions for anything it can't find, falls back to any printing
when a set code is wrong, detects commanders (Partner, Background, Friends
forever, Doctor's companion), and checks legality per format with plain-language
problems. 56 tests.

### 3. The table, on a practice engine
Turn coach, step rail, "Your turn" moment, respond prompts, smart stops,
attack/block flows, stack captions, card preview, grouped log, chat, settings
(animation speed, coach, sound, notifications), keyboard shortcuts. Runs
against `MockTable`, an in-browser scripted table with simple demo cards, so the
whole flow can be felt before the real engine exists. Autopilot tests play 2,
3 and 4 player games to a winner.

### 4. Music
Connect Spotify with PKCE (each player's own account; no secret anywhere),
Web Playback SDK in the tab for Premium, embedded player otherwise, pasted
Spotify links with no sign-in, and SoundCloud shared with the whole table in
sync. Music quietens while the "Your turn" sound plays.

### 5. Mana Dash
320×180 pixel runner (original art), double jump, slide, W-U-B-R-G combo bonus,
pauses itself the moment the table needs you, high scores (this week / all
time) in the browser or in Supabase with a server-side plausibility check.

### 6. Table server
`services/table-server`. Three-word table codes, lobby with seats and decks,
ready-up, host start, reconnect to the same seat (even mid-game, with the open
decision replayed), chat with flood control, shared music on the server clock,
quick deck checks, origin allow-list, idle table cleanup. Runs the rules
engine as one child process per game. 24 tests, including a real WebSocket run
and a child-process run against a stand-in bridge.

## Stop point A: the rules engine (next big build)

`services/rules-bridge` is a Java program that already speaks the protocol
(compiled and run against the table server). It needs XMage wired in, following
the nine steps written in `XMageEngine.java`. This is the largest single piece
of work left and the one that makes real games possible.

**What you need to decide or do:** nothing to buy. You (or Claude Code on your
computer) need Java 17+ and Maven, and one build of XMage from source:

```sh
git clone --depth 1 https://github.com/magefree/mage.git ../mage
cd ../mage && mvn install -DskipTests      # long the first time
```

**Prompt for Claude Code:**

> Read CLAUDE.md, docs/RULES_BRIDGE.md and services/rules-bridge/README.md.
> Implement XMageEngine in services/rules-bridge following the nine steps in its
> comment, starting with steps 1–3 and 6 (load decks, start a two-player duel,
> send per-player snapshots) and a test that plays a scripted game to a winner.
> Then do steps 4–5 (decisions and answers), 7 (log), 8 (smart stops) and 9.
> Map every XMage query to the protocol's Decision kinds with a plain `prompt`
> and `why`, and full costs. Keep the browser unchanged unless the protocol has
> to grow; if it does, change packages/protocol first. Run the table server with
> RULES_ENGINE_CMD pointing at the built jar and play a game in two browser
> windows before calling it done.

## Stop point B: accounts and sync (optional)

**You:** create a free Supabase project and put its URL and anon key in
`apps/web/.env.local`; run `supabase/migrations/0001_init.sql`.

**Prompt:** "Add Supabase sign-in with email magic links. Create the profile on
first sign-in from the table name in settings. Sync decks both ways (the local
store already upserts). Show the shared Mana Dash leaderboard from the
`mana_dash_weekly` view and `minigame_scores`. Have the table server verify the
Supabase token in `join.authToken` and record finished games in `games` and
`game_players` with the service key."

## Stop point C: putting it online

**You choose a host** (all have free or cheap tiers; prices change, check them):

- Web app: Vercel or Netlify (Next.js works on both).
- Table server + rules bridge: one small always-on machine with Java and Node,
  e.g. Fly.io, Railway, Render, or a small VPS. Games are kept in memory, so
  one instance is right for a friend group.

Then set `NEXT_PUBLIC_TABLE_SERVER_URL=wss://…`, `ALLOWED_ORIGINS=https://<site>`,
`HOST=0.0.0.0`, and add the live `/callback/spotify` URL to your Spotify app.

**Prompt:** "Add a Dockerfile for services/table-server that includes Java 17
and the built rules-bridge jar, a health check on /health, and deployment notes
for <host>."

## After that

- Stops editor (choose which steps you always want to stop at), sent to the engine.
- Spectators and "watch a friend's game" links.
- Phone layout for the table (the rest of the app already works on phones).
- Game history page from Supabase.
- More Mana Dash: sounds, a second mini-game, weekly champion badge in the lobby.
