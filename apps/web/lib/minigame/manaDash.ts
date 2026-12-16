/**
 * Mana Dash: a tiny endless runner for the wait between turns.
 * Pure game logic and drawing on a 320×180 canvas, no assets to download.
 * Original pixel art only; no Magic card art.
 */

export const W = 320;
export const H = 180;
const GROUND = 150;
const GRAVITY = 0.42;
const JUMP = -6.9;

export type ManaColor = "W" | "U" | "B" | "R" | "G";
const MANA_ORDER: ManaColor[] = ["W", "U", "B", "R", "G"];
const MANA_RGB: Record<ManaColor, string> = { W: "#F4EBC9", U: "#3E8FD8", B: "#9A8DA8", R: "#E25A3A", G: "#3FA05A" };

interface Thing {
  kind: "goblin" | "bat" | "orb" | "pit";
  x: number;
  y: number;
  w: number;
  h: number;
  color?: ManaColor;
  taken?: boolean;
}

export interface DashState {
  phase: "ready" | "running" | "over";
  t: number;
  speed: number;
  distance: number;
  score: number;
  orbs: number;
  combo: number;
  lastOrbAt: number;
  rainbow: ManaColor[];
  wizard: { y: number; vy: number; jumps: number; slideFrames: number };
  things: Thing[];
  nextSpawn: number;
  flash: { text: string; until: number } | null;
}

export function newGame(): DashState {
  return {
    phase: "ready",
    t: 0,
    speed: 2.3,
    distance: 0,
    score: 0,
    orbs: 0,
    combo: 0,
    lastOrbAt: -999,
    rainbow: [],
    wizard: { y: GROUND, vy: 0, jumps: 0, slideFrames: 0 },
    things: [],
    nextSpawn: 90,
    flash: null,
  };
}

export function jump(s: DashState) {
  if (s.phase === "ready") s.phase = "running";
  if (s.phase !== "running") return;
  if (s.wizard.jumps < 2) {
    s.wizard.vy = s.wizard.jumps === 0 ? JUMP : JUMP * 0.85;
    s.wizard.jumps++;
    s.wizard.slideFrames = 0;
  }
}

export function slide(s: DashState) {
  if (s.phase !== "running") return;
  if (s.wizard.y >= GROUND) s.wizard.slideFrames = 34;
  else s.wizard.vy = Math.max(s.wizard.vy, 4); // fast-fall
}

/** One 1/60 s step. Returns true when the run just ended. */
export function step(s: DashState, rand: () => number = Math.random): boolean {
  if (s.phase !== "running") return false;
  s.t++;
  s.speed = Math.min(6.2, 2.3 + s.t * 0.0016);
  s.distance += s.speed;

  // Wizard physics.
  const wz = s.wizard;
  wz.vy += GRAVITY;
  wz.y += wz.vy;
  const overPit = s.things.some((p) => p.kind === "pit" && 52 > p.x + 3 && 44 < p.x + p.w - 3);
  if (wz.y >= GROUND && !overPit) {
    wz.y = GROUND;
    wz.vy = 0;
    wz.jumps = 0;
  }
  if (wz.slideFrames > 0) wz.slideFrames--;
  if (wz.y > H + 20) return end(s);

  // World.
  for (const thing of s.things) thing.x -= thing.kind === "bat" ? s.speed * 1.15 : s.speed;
  s.things = s.things.filter((th) => th.x + th.w > -10);
  s.nextSpawn -= s.speed;
  if (s.nextSpawn <= 0) spawn(s, rand);

  // Collisions.
  const sliding = wz.slideFrames > 0;
  const box = sliding ? { x: 42, y: wz.y - 9, w: 15, h: 9 } : { x: 44, y: wz.y - 16, w: 10, h: 16 };
  for (const th of s.things) {
    if (th.kind === "pit" || th.taken) continue;
    if (!overlap(box, th)) continue;
    if (th.kind === "orb") {
      th.taken = true;
      collectOrb(s, th.color!);
    } else {
      return end(s);
    }
  }

  s.score = Math.floor(s.distance / 8) + s.orbs;
  return false;
}

function collectOrb(s: DashState, color: ManaColor) {
  s.combo = s.t - s.lastOrbAt < 120 ? s.combo + 1 : 1;
  s.lastOrbAt = s.t;
  s.orbs += 10 * Math.min(s.combo, 5);
  const expected = MANA_ORDER[s.rainbow.length];
  s.rainbow = color === expected ? [...s.rainbow, color] : color === "W" ? ["W"] : [];
  if (s.rainbow.length === 5) {
    s.orbs += 150;
    s.rainbow = [];
    s.flash = { text: "WUBRG! +150", until: s.t + 90 };
  } else if (s.combo >= 3) {
    s.flash = { text: `Combo ×${Math.min(s.combo, 5)}`, until: s.t + 45 };
  }
}

function spawn(s: DashState, rand: () => number) {
  const x = W + 10;
  const roll = rand();
  const difficulty = Math.min(1, s.t / 3000);
  if (roll < 0.34) {
    s.things.push({ kind: "goblin", x, y: GROUND - 12, w: 10, h: 12 });
    if (rand() < 0.6) addOrbArc(s, x - 4, rand);
  } else if (roll < 0.5 + difficulty * 0.1) {
    s.things.push({ kind: "bat", x, y: GROUND - 22, w: 12, h: 7 });
  } else if (roll < 0.66 + difficulty * 0.1) {
    const w = 26 + Math.floor(rand() * (14 + difficulty * 12));
    s.things.push({ kind: "pit", x, y: GROUND, w, h: H - GROUND });
    addOrbArc(s, x + w / 2 - 12, rand);
  } else {
    const height = GROUND - 14 - Math.floor(rand() * 40);
    for (let i = 0; i < 3; i++) s.things.push(orb(x + i * 16, height, nextColor(s, i)));
  }
  s.nextSpawn = 110 + rand() * 90 - difficulty * 40;
}

function addOrbArc(s: DashState, x: number, rand: () => number) {
  const n = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const lift = Math.sin((i / (n - 1)) * Math.PI) * 26;
    s.things.push(orb(x + i * 12, GROUND - 30 - lift, nextColor(s, i)));
  }
}

function orb(x: number, y: number, color: ManaColor): Thing {
  return { kind: "orb", x, y, w: 7, h: 7, color };
}

function nextColor(s: DashState, offset: number): ManaColor {
  return MANA_ORDER[(s.rainbow.length + offset) % 5]!;
}

function end(s: DashState) {
  s.phase = "over";
  return true;
}

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// --- Drawing ------------------------------------------------------------------------

const WIZARD_RUN = [
  [
    "....yyyy....",
    "...yyyyyy...",
    "..yyyyyyyy..",
    ".yyyyyyyyyy.",
    "....pppp....",
    "....pkpk....",
    "....pppp....",
    "...bbbbbb...",
    "..bbbbbbbbs.",
    "..bbbbbbbbs.",
    "...bbbbbb.s.",
    "...bbbbbb.s.",
    "..bbbbbbbb..",
    "...nn..nn...",
    "..nn....nn..",
    ".nn......nn.",
  ],
  [
    "....yyyy....",
    "...yyyyyy...",
    "..yyyyyyyy..",
    ".yyyyyyyyyy.",
    "....pppp....",
    "....pkpk....",
    "....pppp....",
    "...bbbbbb...",
    "..bbbbbbbbs.",
    "..bbbbbbbbs.",
    "...bbbbbb.s.",
    "...bbbbbb.s.",
    "..bbbbbbbb..",
    "....nnnn....",
    "....n..n....",
    "...nn..nn...",
  ],
];

const WIZARD_SLIDE = [
  "......yyyy.....",
  "....yyyyyyyy...",
  "..yyyyyyyyyyyy.",
  "...pppbbbbbbbs.",
  "...pkpbbbbbbbs.",
  "..nnbbbbbbbbbb.",
  ".nn..........n.",
];

const GOBLIN = [
  "..g....g..",
  "..gggggg..",
  ".gggggggg.",
  ".gkggggkg.",
  ".gggggggg.",
  "..gwwwwg..",
  "...gggg...",
  "..rrrrrr..",
  ".rrrrrrrr.",
  "..rrrrrr..",
  "..gg..gg..",
  ".gg....gg.",
];

const BAT = [
  ["v..........v", "vv..vvvv..vv", ".vvvvkkvvvv.", "..vvvvvvvv..", "....v..v....", "............", "............"],
  ["............", "....vvvv....", "..vvvkkvvv..", ".vvvvvvvvvv.", "vv..v..v..vv", "v..........v", "............"],
];

const PALETTE: Record<string, string> = {
  y: "#F0B23C",
  p: "#F1E9D8",
  k: "#1C140F",
  b: "#3E8FD8",
  s: "#8a6a3c",
  n: "#2A1E18",
  g: "#3FA05A",
  r: "#6b3a2a",
  w: "#F1E9D8",
  v: "#7a5a9a",
};

function sprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const color = PALETTE[row[c]!];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + c), Math.round(y + r), 1, 1);
    }
  }
}

export function draw(ctx: CanvasRenderingContext2D, s: DashState, best: number, paused: boolean) {
  // Sky and far hills (parallax).
  ctx.fillStyle = "#10302B";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#173B35";
  for (let i = 0; i < 40; i++) {
    const sx = (i * 53 - s.distance * 0.05) % (W + 20);
    ctx.fillRect((sx + W + 20) % (W + 20) - 10, (i * 37) % 90, 1, 1);
  }
  hills(ctx, s.distance * 0.2, 110, 22, "#1F4A42");
  hills(ctx, s.distance * 0.45, 128, 14, "#2B5C52");

  // Ground with pits cut out.
  const pits = s.things.filter((t) => t.kind === "pit");
  ctx.fillStyle = "#2A1E18";
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = "#4A372B";
  for (let x = -((s.distance * 1) % 8); x < W; x += 8) ctx.fillRect(Math.round(x), GROUND, 4, 1);
  for (const p of pits) {
    ctx.fillStyle = "#10302B";
    ctx.fillRect(Math.round(p.x), GROUND, Math.round(p.w), H - GROUND);
  }

  // Things.
  for (const th of s.things) {
    if (th.kind === "goblin") sprite(ctx, GOBLIN, th.x, th.y);
    else if (th.kind === "bat") sprite(ctx, BAT[Math.floor(s.t / 8) % 2]!, th.x, th.y);
    else if (th.kind === "orb" && !th.taken) drawOrb(ctx, th.x, th.y + Math.sin((s.t + th.x) / 9) * 1.5, MANA_RGB[th.color!]);
  }

  // Wizard.
  const wz = s.wizard;
  if (wz.slideFrames > 0) sprite(ctx, WIZARD_SLIDE, 41, wz.y - 7);
  else sprite(ctx, WIZARD_RUN[wz.y < GROUND ? 1 : Math.floor(s.t / 7) % 2]!, 43, wz.y - 16);

  // HUD.
  ctx.font = "8px Silkscreen, monospace";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#F1E9D8";
  ctx.fillText(`SCORE ${s.score}`, 6, 5);
  ctx.fillStyle = "#C9BFAA";
  ctx.fillText(`BEST ${Math.max(best, s.score)}`, 6, 15);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < s.rainbow.length ? MANA_RGB[MANA_ORDER[i]!] : "#2B5C52";
    ctx.fillRect(W - 46 + i * 8, 6, 6, 6);
  }
  if (s.flash && s.t < s.flash.until) center(ctx, s.flash.text, 44, "#F0B23C");

  if (s.phase === "ready") panel(ctx, "MANA DASH", "Space or tap to run");
  if (s.phase === "over") panel(ctx, `SCORE ${s.score}`, "Space or tap to run again");
  if (paused && s.phase === "running") panel(ctx, "PAUSED", "Your move at the table");
}

function hills(ctx: CanvasRenderingContext2D, offset: number, base: number, amp: number, color: string) {
  ctx.fillStyle = color;
  for (let x = 0; x < W; x += 2) {
    const h = Math.sin((x + offset) / 37) * amp * 0.6 + Math.sin((x + offset) / 13) * amp * 0.25 + amp;
    ctx.fillRect(x, base - h, 2, GROUND - base + h);
  }
}

function drawOrb(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  const rows = [".xxx.", "xxxxx", "xxxxx", "xxxxx", ".xxx."];
  ctx.fillStyle = color;
  rows.forEach((row, r) => [...row].forEach((ch, c) => ch === "x" && ctx.fillRect(Math.round(x + c), Math.round(y + r), 1, 1)));
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(Math.round(x + 1), Math.round(y + 1), 1, 1);
}

function center(ctx: CanvasRenderingContext2D, text: string, y: number, color: string) {
  ctx.fillStyle = color;
  const w = ctx.measureText(text).width;
  ctx.fillText(text, Math.round((W - w) / 2), y);
}

function panel(ctx: CanvasRenderingContext2D, title: string, sub: string) {
  ctx.fillStyle = "rgba(28,20,15,0.78)";
  ctx.fillRect(60, 60, 200, 46);
  ctx.font = "16px Silkscreen, monospace";
  center(ctx, title, 66, "#F0B23C");
  ctx.font = "8px Silkscreen, monospace";
  center(ctx, sub, 90, "#F1E9D8");
}
