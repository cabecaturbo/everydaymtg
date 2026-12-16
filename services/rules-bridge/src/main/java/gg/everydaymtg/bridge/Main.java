package gg.everydaymtg.bridge;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Entry point: one process, one game. Reads JSON lines from the table
 * server on stdin, hands them to the engine, and writes the engine's
 * messages to stdout. Logging goes to stderr only; stdout is the protocol.
 *
 * Protocol: docs/RULES_BRIDGE.md
 */
public final class Main {
    public static void main(String[] args) throws Exception {
        Out out = new Out(new PrintStream(System.out, true, StandardCharsets.UTF_8));
        // Anything else that prints to System.out would corrupt the protocol, so point it at stderr.
        System.setOut(System.err);

        Engine engine = new XMageEngine(out);
        out.send(message("ready", "engine", "xmage", "version", engine.version()));

        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isBlank()) continue;
            Map<String, Object> msg;
            try {
                msg = Json.object(Json.parse(line));
            } catch (IllegalArgumentException e) {
                System.err.println("Ignored a line that isn't JSON: " + e.getMessage());
                continue;
            }
            String type = Json.string(msg, "type");
            try {
                switch (type == null ? "" : type) {
                    case "start" -> engine.start(Json.object(msg.get("game")));
                    case "answer" -> engine.answer(
                            Json.string(msg, "playerId"), Json.string(msg, "decisionId"), Json.object(msg.get("answer")));
                    case "concede" -> engine.concede(Json.string(msg, "playerId"));
                    case "stop" -> {
                        engine.stop();
                        return;
                    }
                    default -> System.err.println("Ignored unknown message type: " + type);
                }
            } catch (RuntimeException e) {
                e.printStackTrace();
                out.send(message("error", "message", "The rules engine hit a problem: " + e.getMessage(), "fatal", Boolean.TRUE));
            }
        }
        engine.stop();
    }

    /** message("error", "message", "…", "fatal", true) → {"type":"error","message":"…","fatal":true} */
    public static Map<String, Object> message(String type, Object... keyValues) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        for (int i = 0; i + 1 < keyValues.length; i += 2) m.put(String.valueOf(keyValues[i]), keyValues[i + 1]);
        return m;
    }

    /** Thread-safe line writer: XMage runs game logic on its own threads. */
    public static final class Out {
        private final PrintStream stream;

        Out(PrintStream stream) {
            this.stream = stream;
        }

        public synchronized void send(Map<String, Object> message) {
            stream.println(Json.write(message));
            stream.flush();
        }
    }
}
