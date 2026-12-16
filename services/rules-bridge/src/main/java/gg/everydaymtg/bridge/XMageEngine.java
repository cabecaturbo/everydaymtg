package gg.everydaymtg.bridge;

import java.util.Map;

/**
 * Where XMage plugs in. THIS IS THE STOP POINT: everything around it (the
 * process, the protocol, the table server, the browser) is built and tested;
 * this class still has to drive a real XMage game.
 *
 * Until then it tells the table, in plain words, that the game can't start.
 *
 * ---------------------------------------------------------------------------
 * Plan (mirror what XMage's own server does in GameController, minus the
 * networking). Class names are from XMage 1.4.5x; check each against your
 * checkout, they move between releases.
 *
 *  1. Card database. Run XMage's card scanner once per process
 *     (CardScanner.scan(), backed by CardRepository's H2 file). Point it at a
 *     shared folder so the database is built once, not per game.
 *
 *  2. Decks. For each player, turn the DeckSubmission into XMage's
 *     DeckCardLists (DeckCardInfo per card: name, set code, collector number),
 *     then Deck.load(...). Run the format's validator (the Commander and
 *     Constructed DeckValidator classes) and send "deckProblems" with its
 *     messages if it fails, rewritten as sentences.
 *
 *  3. The game. Commander: the CommanderFreeForAll game type (40 life,
 *     commander damage, tax). Modern and Standard: TwoPlayerDuel. Build
 *     GameOptions / MatchOptions the way GameController does, add one
 *     HumanPlayer per seat, keep a map of seat id ⇄ XMage player UUID.
 *
 *  4. Questions. Register a player-query listener on the game
 *     (game.addPlayerQueryEventListener). Each PlayerQueryEvent (ask,
 *     pick target, pick ability, select, play mana, choose choice, amount,
 *     declare attackers/blockers, mulligan…) becomes one Decision for that
 *     seat: prompt, why, options with full costs, min/max. Keep the event so
 *     the answer can be routed back.
 *
 *  5. Answers. answer(...) looks up the open event and calls the matching
 *     HumanPlayer response method (setResponseUUID / Boolean / Integer /
 *     String, the same calls GameController's sendPlayer* methods make).
 *     Decline anything that doesn't match the open decision.
 *
 *  6. Snapshots. After every state change, build a GameView per seat (it
 *     already hides other players' hands) and map it to GameSnapshot.
 *     Send one "snapshot" per seat. Card ids: use XMage's object UUIDs.
 *     scryfallId can be looked up once per card name and cached.
 *
 *  7. Log. Turn game log messages and table events into GameEvent
 *     sentences; mark private ones (draws) with playerIds.
 *
 *  8. Smart stops. Skip priority when the seat has nothing castable, auto-pay
 *     unambiguous mana, auto-pick a sole legal target. XMage has per-player
 *     "user skip" settings (PlayerImpl user data) that cover most of this.
 *
 *  9. End. On game end send the final snapshots, then "gameOver" with the
 *     winner and a plain reason ("21 commander damage from Trazyn").
 *
 * Test against the browser by setting RULES_ENGINE_CMD to
 *   java -jar services/rules-bridge/target/rules-bridge.jar
 * and opening a table with two browser windows.
 * ---------------------------------------------------------------------------
 */
final class XMageEngine implements Engine {
    private final Main.Out out;

    XMageEngine(Main.Out out) {
        this.out = out;
    }

    @Override
    public String version() {
        return "skeleton";
    }

    @Override
    public void start(Map<String, Object> game) {
        System.err.println("Asked to start game " + game.get("gameId") + " (" + game.get("format") + ")");
        out.send(Main.message(
                "error",
                "message", "The rules bridge is running, but XMage isn't wired into it yet, so this game can't start.",
                "fatal", Boolean.TRUE));
    }

    @Override
    public void answer(String playerId, String decisionId, Map<String, Object> answer) {
        // Step 5.
    }

    @Override
    public void concede(String playerId) {
        // game.concede(uuidFor(playerId)) once step 3 exists.
    }

    @Override
    public void stop() {
        // End the XMage game and release its threads.
    }
}
