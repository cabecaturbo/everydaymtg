import { missingEngine, processEngine } from "./engine.js";
import { createTableServer } from "./server.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";
const command = process.env.RULES_ENGINE_CMD?.trim();
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const server = createTableServer({
  engines: command ? processEngine(command) : missingEngine,
  allowedOrigins,
});

server.http.listen(port, host, () => {
  console.log(`Everyday MTG table server on ws://${host}:${port}/tables/<code>`);
  console.log(command ? `Rules engine: ${command}` : "Rules engine: not configured yet (lobby, chat and music work; games can't start).");
  if (allowedOrigins.length === 0) console.log("Accepting connections from any site. Set ALLOWED_ORIGINS before putting this online.");
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void server.close().then(() => process.exit(0));
  });
}
