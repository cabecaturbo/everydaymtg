"use client";

import { useSettings } from "./settings";

/**
 * Every sound is synthesised with Web Audio, so there are no audio files to
 * download before a game. Short and soft on purpose: they confirm, never nag.
 */

let ctx: AudioContext | null = null;
let duckListeners: Array<(ducked: boolean) => void> = [];

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, duration: number, type: OscillatorType, gain: number) {
  const a = audio();
  if (!a) return;
  const { sound, effectsVolume } = useSettings.getState();
  if (!sound || effectsVolume <= 0) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t0 = a.currentTime + start;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain * effectsVolume, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function noise(start: number, duration: number, gain: number, filterFreq: number) {
  const a = audio();
  if (!a) return;
  const { sound, effectsVolume } = useSettings.getState();
  if (!sound || effectsVolume <= 0) return;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * duration), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = filterFreq;
  const g = a.createGain();
  g.gain.value = gain * effectsVolume;
  src.connect(filter).connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

export const sfx = {
  /** A rising brass chord: the game is yours. */
  yourTurn() {
    duck(1500);
    tone(392, 0, 0.5, "triangle", 0.18);
    tone(494, 0.06, 0.5, "triangle", 0.15);
    tone(587, 0.12, 0.7, "triangle", 0.15);
    tone(784, 0.2, 0.9, "sine", 0.1);
  },
  /** A gentle two-note nudge: someone's spell gives you a chance to respond. */
  respond() {
    tone(660, 0, 0.18, "sine", 0.12);
    tone(880, 0.1, 0.25, "sine", 0.1);
  },
  draw() {
    noise(0, 0.12, 0.25, 2400);
  },
  cast() {
    noise(0, 0.25, 0.3, 900);
    tone(330, 0.02, 0.2, "sine", 0.08);
  },
  damage() {
    tone(110, 0, 0.25, "sawtooth", 0.12);
    noise(0, 0.15, 0.25, 300);
  },
  click() {
    tone(1200, 0, 0.05, "square", 0.03);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.6, "triangle", 0.14));
  },
};

/** Music players subscribe to this to dip their volume under the your-turn sound. */
export function onDuck(listener: (ducked: boolean) => void) {
  duckListeners.push(listener);
  return () => {
    duckListeners = duckListeners.filter((l) => l !== listener);
  };
}

function duck(ms: number) {
  for (const l of duckListeners) l(true);
  setTimeout(() => {
    for (const l of duckListeners) l(false);
  }, ms);
}
