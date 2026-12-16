"use client";

import type { GameSnapshot } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useGame } from "@/lib/game/store";
import { speedFactor, useSettings } from "@/lib/settings";

/**
 * The one big moment: a brass band sweeps the table with "Your turn".
 * Under 1.5 seconds, never blocks a click (pointer-events: none).
 */
export function MomentOverlay() {
  const moment = useGame((s) => s.moment);
  const clear = useGame((s) => s.clearMoment);
  const speed = useSettings((s) => s.animationSpeed);
  const factor = speedFactor(speed);

  useEffect(() => {
    if (!moment) return;
    const t = setTimeout(clear, moment.kind === "yourTurn" ? 1500 * Math.max(factor, 0.4) : 1400);
    return () => clearTimeout(t);
  }, [moment, clear, factor]);

  if (factor === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      <AnimatePresence>
        {moment?.kind === "yourTurn" && (
          <motion.div key={moment.id} className="absolute inset-0 flex items-center">
            <motion.div
              className="absolute inset-0 bg-walnut-deep"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.45, 0.45, 0] }}
              transition={{ duration: 1.4 * factor, times: [0, 0.15, 0.7, 1] }}
            />
            <motion.div
              className="relative w-full bg-gradient-to-r from-brass-deep via-brass to-brass-glow py-6 shadow-[0_0_80px_rgba(240,178,60,0.55)]"
              initial={{ x: "-105%", skewY: -4 }}
              animate={{ x: ["-105%", "0%", "0%", "105%"] }}
              transition={{ duration: 1.35 * factor, times: [0, 0.22, 0.72, 1], ease: [0.2, 0.8, 0.2, 1] }}
            >
              <div className="mx-auto flex max-w-5xl items-baseline justify-between gap-6 px-10">
                <span className="font-display text-6xl font-extrabold leading-none tracking-tight text-walnut-deep display-condensed md:text-[7rem]">
                  {moment.title}
                </span>
                {moment.subtitle && (
                  <span className="hidden truncate font-display text-2xl font-bold text-walnut/80 md:block">{moment.subtitle}</span>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
        {moment?.kind === "respond" && (
          <motion.div
            key={moment.id}
            initial={{ opacity: 0, y: -20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ type: "spring", stiffness: 400, damping: 28 }}
            className="absolute left-1/2 top-20 -translate-x-1/2 rounded-full bg-brass px-6 py-2 font-display text-2xl font-extrabold text-walnut-deep shadow-brass display-condensed"
          >
            {moment.title}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** End of game: who won and how, with confetti in the winner's colour. */
export function GameOverOverlay({ snapshot, onPlayAgain }: { snapshot: GameSnapshot; onPlayAgain: () => void }) {
  if (!snapshot.winnerId) return null;
  const winner = snapshot.players.find((p) => p.id === snapshot.winnerId);
  const youWon = snapshot.winnerId === snapshot.you;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-walnut-deep/80 p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-over-title"
    >
      {youWon && <Confetti color={winner?.color ?? "W"} />}
      <motion.div
        initial={{ y: 30, scale: 0.95 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.15 }}
        className="relative w-full max-w-md rounded-2xl border border-black/30 bg-walnut p-8 text-center shadow-lift"
      >
        <h2 id="game-over-title" className="font-display text-6xl font-extrabold display-condensed">
          {youWon ? "You win" : winner ? `${winner.name} wins` : "Game over"}
        </h2>
        {snapshot.endReason && <p className="mt-2 text-parchment-dim">Won by {snapshot.endReason}, in round {snapshot.round}.</p>}
        <div className="mt-6 flex justify-center gap-3">
          <button className="btn-brass" onClick={onPlayAgain}>
            Play again
          </button>
          <a className="btn-quiet" href="/">
            Leave the table
          </a>
        </div>
      </motion.div>
    </motion.div>
  );
}

const CONFETTI: Record<string, string[]> = {
  W: ["#F4EBC9", "#F0B23C", "#FFFFFF"],
  U: ["#3E8FD8", "#7FB7C9", "#F0B23C"],
  B: ["#9A8DA8", "#F0B23C", "#F1E9D8"],
  R: ["#E25A3A", "#F0B23C", "#FFD27A"],
  G: ["#3FA05A", "#F0B23C", "#9fe0b0"],
};

function Confetti({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const palette = CONFETTI[color] ?? CONFETTI.W!;
    const bits = Array.from({ length: 160 }, () => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 200,
      y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 16 - 4,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      c: palette[Math.floor(Math.random() * palette.length)]!,
      w: 6 + Math.random() * 6,
    }));
    let frame = 0;
    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const b of bits) {
        b.vy += 0.38;
        b.x += b.vx;
        b.y += b.vy;
        b.r += b.vr;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2);
        ctx.restore();
      }
      if (++frame < 240) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [color]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0" aria-hidden />;
}
