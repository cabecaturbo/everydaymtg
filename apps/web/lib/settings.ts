"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AnimationSpeed = "normal" | "fast" | "instant";

interface SettingsState {
  playerName: string;
  animationSpeed: AnimationSpeed;
  /** Turn coach: large step-by-step instructions. Off = only the step rail. */
  coach: boolean;
  sound: boolean;
  effectsVolume: number;
  musicVolume: number;
  notifications: boolean;
  set: (patch: Partial<Omit<SettingsState, "set">>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      playerName: "",
      animationSpeed: "normal",
      coach: true,
      sound: true,
      effectsVolume: 0.6,
      musicVolume: 0.7,
      notifications: true,
      set: (patch) => set(patch),
    }),
    { name: "everyday-mtg-settings" },
  ),
);

/** Multiplier applied to every animation duration. */
export function speedFactor(speed: AnimationSpeed): number {
  if (speed === "instant") return 0;
  if (speed === "fast") return 0.5;
  return 1;
}
