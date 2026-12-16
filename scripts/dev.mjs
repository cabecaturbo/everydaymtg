// Runs the web app and the table server together: `npm run dev`.
// Each line is prefixed so you can tell them apart; Ctrl+C stops both.
import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const jobs = [
  { name: "web   ", color: "\x1b[33m", args: ["run", "dev", "-w", "@everyday/web"] },
  { name: "server", color: "\x1b[36m", args: ["run", "dev", "-w", "@everyday/table-server"] },
];

const children = jobs.map(({ name, color, args }) => {
  const child = spawn(npm, args, { stdio: ["inherit", "pipe", "pipe"], env: process.env });
  const prefix = `${color}${name}\x1b[0m │ `;
  for (const stream of [child.stdout, child.stderr]) {
    let buffered = "";
    stream.on("data", (chunk) => {
      buffered += chunk;
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) process.stdout.write(prefix + line + "\n");
    });
  }
  child.on("exit", (code) => {
    process.stdout.write(`${prefix}stopped (${code ?? "signal"})\n`);
    for (const other of children) if (other !== child) other.kill("SIGINT");
    process.exitCode = code ?? 0;
  });
  return child;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => children.forEach((c) => c.kill(signal)));
}
