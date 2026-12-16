"use client";

import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export interface ScoreEntry {
  id: string;
  name: string;
  score: number;
  at: number;
}

const KEY = "everyday-mtg-mana-dash-v1";
const NO_SCORES: ScoreEntry[] = [];
let scores: ScoreEntry[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    scores = JSON.parse(localStorage.getItem(KEY) ?? "[]") as ScoreEntry[];
  } catch {
    scores = [];
  }
}

/** Highest score possible for a run of this length; anything above it is rejected server-side too. */
export function plausibleMax(frames: number) {
  return Math.ceil((frames * 6.2) / 8 + frames * 2.5 + 2000);
}

export function saveScore(name: string, score: number, frames: number) {
  load();
  if (score <= 0 || score > plausibleMax(frames)) return;
  scores = [...scores, { id: crypto.randomUUID(), name, score, at: Date.now() }].sort((a, b) => b.score - a.score).slice(0, 100);
  try {
    localStorage.setItem(KEY, JSON.stringify(scores));
  } catch {
    // Storage full: the score is kept for this session.
  }
  for (const l of listeners) l();
  const sb = supabase();
  if (sb) {
    void sb.auth.getUser().then(({ data }) => {
      if (data.user) void sb.rpc("submit_minigame_score", { p_score: score, p_frames: frames });
    });
  }
}

export function useScores() {
  return useSyncExternalStore(
    (cb) => {
      load();
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      load();
      return scores;
    },
    () => NO_SCORES,
  );
}

/** Scores since the most recent Monday, 00:00 local time. */
export function thisWeek(entries: ScoreEntry[]) {
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return entries.filter((e) => e.at >= monday.getTime());
}
