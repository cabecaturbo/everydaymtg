# Rules bridge

One process per game. Reads the table server's messages as JSON lines on stdin,
runs the game in XMage, and writes snapshots, decisions and log lines to stdout.
The protocol is in [docs/RULES_BRIDGE.md](../../docs/RULES_BRIDGE.md).

**State:** the process, the JSON handling and the message loop are written and
have been run against the table server. `XMageEngine` is a skeleton: it answers
"XMage isn't wired in yet" so the table shows a clear message. Wiring XMage in
is the next big step; the plan is in the comment at the top of
`src/main/java/gg/everydaymtg/bridge/XMageEngine.java`.

## Build

Needs Java 17+ and Maven.

1. Build XMage once so its modules are in your local Maven repository:

   ```sh
   git clone --depth 1 https://github.com/magefree/mage.git ../mage
   cd ../mage && mvn install -DskipTests
   ```

2. In `pom.xml`, set `xmage.version` to the version in XMage's root `pom.xml` and
   uncomment the XMage dependencies (check the artifact names against the
   checkout).

3. Build the jar:

   ```sh
   cd services/rules-bridge
   mvn package
   ```

4. Point the table server at it:

   ```sh
   RULES_ENGINE_CMD="java -jar services/rules-bridge/target/rules-bridge.jar" npm run dev
   ```

The skeleton has no dependencies, so `mvn package` works before step 1 too, and
you can try it by hand:

```sh
echo '{"type":"start","game":{"gameId":"g","format":"modern","players":[]}}' \
  | java -jar target/rules-bridge.jar
```

## Rules for this code

- stdout is the protocol. Log to stderr. `Main` already points `System.out` at
  stderr so stray prints from XMage can't corrupt the stream.
- Each player gets their own snapshot; never send one player's hand to another.
- Messages players read (prompts, errors, log lines) are plain sentences.
