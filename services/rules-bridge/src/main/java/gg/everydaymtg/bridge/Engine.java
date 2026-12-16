package gg.everydaymtg.bridge;

import java.util.Map;

/** One game's rules. Messages in are already parsed; messages out go through Main.Out. */
public interface Engine {
    String version();

    /** game = { gameId, format, players: [{ id, name, deck: DeckSubmission }] } */
    void start(Map<String, Object> game);

    /** answer = the protocol's Answer object (optionIds, number, bool, pass, cancel, attacks, blocks). */
    void answer(String playerId, String decisionId, Map<String, Object> answer);

    void concede(String playerId);

    void stop();
}
