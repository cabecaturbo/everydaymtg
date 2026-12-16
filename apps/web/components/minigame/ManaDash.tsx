"use client";

import { useEffect, useRef, useState } from "react";
import { draw, H, jump, newGame, slide, step, W, type DashState } from "@/lib/minigame/manaDash";
import { saveScore, useScores } from "@/lib/scores";
import { useSettings } from "@/lib/settings";

/**
 * The canvas runs at 320×180 and is scaled up by whole numbers with no
 * smoothing, so the pixels stay crisp. Keyboard: Space / ↑ / W to jump
 * (twice for a double jump), ↓ / S to slide. Touch: tap to jump, swipe down
 * to slide.
 */
export function ManaDash({ paused = false, autoFocus = false }: { paused?: boolean; autoFocus?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<DashState>(newGame());
  const pausedRef = useRef(paused);
  const scores = useScores();
  const best = scores[0]?.score ?? 0;
  const bestRef = useRef(best);
  const name = useSettings((s) => s.playerName);
  const [lastScore, setLastScore] = useState<number | null>(null);

  pausedRef.current = paused;
  bestRef.current = best;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const frame = (now: number) => {
      acc += Math.min(100, now - last);
      last = now;
      while (acc >= 1000 / 60) {
        acc -= 1000 / 60;
        if (!pausedRef.current && step(game.current)) {
          const s = game.current;
          setLastScore(s.score);
          saveScore(name, s.score, s.t);
        }
      }
      draw(ctx, game.current, bestRef.current, pausedRef.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    if (autoFocus) el.focus();
    return () => cancelAnimationFrame(raf);
  }, [name, autoFocus]);

  function press() {
    if (pausedRef.current) return;
    if (game.current.phase === "over") game.current = newGame();
    jump(game.current);
  }

  const touchStart = useRef<number | null>(null);

  return (
    <div className="space-y-2">
      <canvas
        ref={canvas}
        width={W}
        height={H}
        tabIndex={0}
        aria-label="Mana Dash. Press Space to jump, down arrow to slide."
        className="block aspect-video w-full cursor-pointer rounded-lg bg-felt-deep outline-none [image-rendering:pixelated] focus-visible:ring-2 focus-visible:ring-brass"
        onKeyDown={(e) => {
          if ([" ", "ArrowUp", "w", "W"].includes(e.key)) {
            e.preventDefault();
            press();
          } else if (["ArrowDown", "s", "S"].includes(e.key)) {
            e.preventDefault();
            slide(game.current);
          }
        }}
        onPointerDown={(e) => {
          touchStart.current = e.clientY;
        }}
        onPointerUp={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (start !== null && e.clientY - start > 24) slide(game.current);
          else press();
        }}
      />
      <p className="text-xs text-parchment-faint">
        Space to jump (twice for a double jump), ↓ to slide. Grab mana in W-U-B-R-G order for a bonus.
        {lastScore !== null && ` Last run: ${lastScore}.`}
      </p>
    </div>
  );
}
