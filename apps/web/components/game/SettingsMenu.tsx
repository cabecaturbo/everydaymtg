"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { useGame } from "@/lib/game/store";
import { useSettings, type AnimationSpeed } from "@/lib/settings";

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const settings = useSettings();
  const concede = useGame((s) => s.concede);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );

  return (
    <div className="relative">
      <button className="btn-ghost py-1.5" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Settings
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-full z-50 mt-2 w-72 space-y-4 rounded-xl border border-black/40 bg-walnut p-4 shadow-lift"
          >
            <Toggle
              label="Turn coach"
              description="Large step-by-step instructions. Turn off for just the step rail."
              checked={settings.coach}
              onChange={(coach) => settings.set({ coach })}
            />
            <Toggle label="Sound effects" checked={settings.sound} onChange={(sound) => settings.set({ sound })} />
            <fieldset>
              <legend className="text-sm font-bold">Animation speed</legend>
              <div className="mt-1.5 flex gap-1 rounded-lg bg-walnut-deep p-1">
                {(["normal", "fast", "instant"] as AnimationSpeed[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => settings.set({ animationSpeed: s })}
                    aria-pressed={settings.animationSpeed === s}
                    className={`flex-1 rounded-md py-1 text-sm capitalize ${
                      settings.animationSpeed === s ? "bg-parchment text-walnut-deep" : "text-parchment-dim"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </fieldset>
            {permission !== "unsupported" && (
              <div>
                <p className="text-sm font-bold">Turn alerts</p>
                <p className="text-xs text-parchment-dim">A browser notification when it's your turn and this tab is in the background.</p>
                <button
                  className="btn-quiet mt-2 py-1"
                  disabled={permission !== "default"}
                  onClick={async () => setPermission(await Notification.requestPermission())}
                >
                  {permission === "granted" ? "Turn alerts are on" : permission === "denied" ? "Blocked in browser settings" : "Turn on alerts"}
                </button>
              </div>
            )}
            <button
              className="btn w-full border border-danger/50 text-[#f4a596] hover:bg-danger/10"
              onClick={() => {
                if (window.confirm("Concede this game?")) concede();
                setOpen(false);
              }}
            >
              Concede
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Toggle({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <span>
        <span className="block text-sm font-bold">{label}</span>
        {description && <span className="block text-xs text-parchment-dim">{description}</span>}
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-walnut-deep transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-parchment-dim after:transition-transform peer-checked:bg-brass peer-checked:after:translate-x-4 peer-checked:after:bg-walnut-deep peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brass-glow"
      />
    </label>
  );
}
