// A stand-in rules bridge that speaks the same JSON-lines protocol as the
// real one (docs/RULES_BRIDGE.md). It doesn't play Magic: it sends one
// snapshot per player, asks the first player one question, and ends the game
// when they answer. Useful as a reference when writing the XMage bridge.
import { createInterface } from "node:readline";

const send = (message) => process.stdout.write(JSON.stringify(message) + "\n");
let game = null;

send({ type: "ready", engine: "fake-bridge", version: "0" });

createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  if (message.type === "start") {
    game = message.game;
    const ids = game.players.map((p) => p.id);
    for (const player of game.players) {
      send({
        type: "snapshot",
        playerId: player.id,
        snapshot: {
          gameId: game.gameId, version: 1, format: game.format, round: 1, turnNumber: 1,
          activePlayerId: ids[0], priorityPlayerId: ids[0], step: "main1", turnOrder: ids,
          players: [], stack: [], you: player.id, waiting: null,
        },
      });
    }
    send({ type: "events", events: [{ id: "e1", at: Date.now(), kind: "turnStart", text: `${game.players[0].name}'s turn.` }] });
    send({ type: "decision", playerId: ids[0], decision: { id: "d1", kind: "yesNo", prompt: "End the test game?", options: [], min: 0, max: 0, cancellable: false } });
  } else if (message.type === "answer" && game) {
    send({ type: "decisionCleared", playerId: message.playerId, decisionId: message.decisionId });
    send({ type: "gameOver", winnerId: message.playerId, reason: "the test ending" });
  } else if (message.type === "stop") {
    process.exit(0);
  }
});
