# Rules bridge protocol

The table server runs the rules engine as a **child process, one per game**,
and talks to it with **one JSON object per line** on stdin/stdout. Anything
the bridge prints to stderr goes to the server's log. Nothing else is shared,
so the bridge can be written in any language; the plan is Java, because the
engine is XMage.

```
browser ⇄ WebSocket ⇄ table server (TypeScript) ⇄ stdin/stdout ⇄ rules bridge (Java + XMage)
```

The bridge is the only process that knows every hidden card. It must send
each player a snapshot built **for that player**: their own hand in full,
everyone else's hand as a count, face-down cards hidden. The table server
never merges or rebroadcasts snapshots, so a mistake here is the only way
hidden information can leak.

All game types (`GameSnapshot`, `Decision`, `Answer`, `GameEvent`,
`DeckSubmission`) are defined once in `packages/protocol/src/index.ts`. The
bridge emits exactly those shapes.

## Table server → bridge

| Message | When |
| --- | --- |
| `{"type":"start","game":{"gameId","format","players":[{"id","name","deck"}]}}` | Once, right after launch. Players are in seat order; the bridge decides who goes first. |
| `{"type":"answer","playerId","decisionId","answer"}` | A player answered the decision the bridge sent them. The server only forwards answers to the decision that is currently open. |
| `{"type":"concede","playerId"}` | A player conceded. |
| `{"type":"stop"}` | Shut down. The process is killed 2 seconds later if it hasn't exited. |

## Bridge → table server

| Message | Meaning |
| --- | --- |
| `{"type":"ready","engine":"xmage","version":"…"}` | Optional hello, logged. |
| `{"type":"snapshot","playerId","snapshot"}` | The whole table as `playerId` may see it. Send one per player after anything visible changes. |
| `{"type":"decision","playerId","decision"}` | The game is waiting on `playerId`. At most one open decision per player. |
| `{"type":"decisionCleared","playerId","decisionId","reason"?}` | A decision went away without an answer (timed out, made moot). |
| `{"type":"events","events":[…],"playerIds"?}` | Log lines. Leave out `playerIds` to show everyone; list ids for private lines ("You drew Sol Ring." to the drawer, "Sam drew a card." to the rest). |
| `{"type":"deckProblems","playerId","problems":["…"]}` | The engine's own deck check failed (banned card, colour identity). Everyone goes back to the lobby. |
| `{"type":"gameOver","winnerId"?,"reason"}` | Send the final snapshots (with `winnerId` and `endReason` filled in) first. |
| `{"type":"error","message","fatal"}` | `fatal: true` ends the game. Write the message for players, not developers. |

## What "good" looks like (the reasons this app exists)

These come straight from playing Moxgate. The bridge is where most of them are won or lost.

- **Every decision says what it wants and why.** `prompt` is the question
  ("Choose a target for Lightning Bolt"); `why` is the reason it's being asked
  ("Sam cast it and you have Counterspell open"). Never send a bare "Choose".
- **Costs are complete.** If an option taps, sacrifices or discards anything,
  every part is in `cost.parts`, with the card's id and name, and
  `includesCommander` when a commander could be sacrificed.
- **Don't ask when there's nothing to decide.** No priority stop when the
  player has nothing they could cast; a single legal target is chosen
  automatically and logged. Players set extra stops in the browser
  (`setStops`, forwarded later).
- **Mana pays itself** when there is one sensible way to pay. Ask only when the
  choice matters (which colour, which source).
- **Events are sentences.** "Sam cast Lightning Bolt targeting you." with ids
  so the browser can animate and highlight.

## Trying it without XMage

`services/table-server/test/fixtures/fake-bridge.mjs` is a forty-line bridge
that speaks this protocol (it asks one question and ends the game). Run the
server with it to watch the plumbing work:

```sh
RULES_ENGINE_CMD="node services/table-server/test/fixtures/fake-bridge.mjs" npm run dev:server
```

It sends empty boards, so the browser table has nothing to draw; it exists to
test the pipe, not to play.
