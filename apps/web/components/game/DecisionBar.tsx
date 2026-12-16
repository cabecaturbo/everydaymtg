"use client";

import { describeCost, type Answer, type Decision, type GameSnapshot } from "@everyday/protocol";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useGame } from "@/lib/game/store";
import { useSettings } from "@/lib/settings";
import { useInteraction, useTableUi } from "./interaction";

interface Action {
  label: string;
  run: () => void;
  primary?: boolean;
  disabled?: boolean;
  key?: string;
}

/**
 * The turn coach: one plain instruction for what the game needs right now,
 * on the table beside the cards involved, with the actions that answer it.
 */
export function DecisionBar({ onOpenArcade }: { onOpenArcade: () => void }) {
  const { decision, snapshot } = useInteraction();
  const answer = useGame((s) => s.answer);
  const coach = useSettings((s) => s.coach);
  const ui = useTableUi();

  useEffect(() => {
    ui.reset();
    // A new decision starts with a clean selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decision?.id]);

  if (!snapshot) return null;
  if (snapshot.winnerId) return null;

  if (!decision) {
    const waiting = snapshot.waiting;
    const who = waiting ? snapshot.players.find((p) => p.id === waiting.playerId)?.name : null;
    return (
      <div className="flex min-h-[4.5rem] items-center justify-center gap-4 text-parchment-dim">
        {waiting && who ? (
          <>
            <span className="text-base" aria-live="polite">
              Waiting on {who}: {waiting.doing}
              <WaitingDots />
            </span>
            <button className="btn-quiet py-1.5" onClick={onOpenArcade}>
              Play Mana Dash while you wait
            </button>
          </>
        ) : (
          <span className="text-sm">The table is moving…</span>
        )}
      </div>
    );
  }

  const { title, why, actions, hint } = describe(decision, snapshot, answer, ui);
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={decision.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.18 }}
        className="flex min-h-[4.5rem] flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4"
        role="region"
        aria-label="What the game needs from you"
      >
        <div className="max-w-[46ch] text-center md:text-left">
          <p
            className={`font-display font-extrabold leading-tight text-brass display-condensed ${coach ? "text-3xl" : "text-xl"}`}
            aria-live="assertive"
          >
            {title}
          </p>
          {coach && why && <p className="mt-0.5 text-sm text-parchment-dim">{why}</p>}
          {coach && hint && <p className="mt-0.5 text-xs text-parchment-faint">{hint}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions.map((a) => (
            <GuardedButton key={a.label} action={a} />
          ))}
        </div>
        <Shortcuts actions={actions} />
      </motion.div>
    </AnimatePresence>
  );
}

function describe(
  decision: Decision,
  snapshot: GameSnapshot,
  answer: (a: Answer) => void,
  ui: ReturnType<typeof useTableUi.getState>,
): { title: string; why?: string; hint?: string; actions: Action[] } {
  const name = (id?: string) => snapshot.players.flatMap((p) => [...p.battlefield, ...(p.hand ?? []), ...p.command]).find((c) => c.id === id)?.name;

  switch (decision.kind) {
    case "priority":
      return {
        title: decision.prompt,
        why: decision.why,
        hint: decision.playable?.length ? "Click a glowing card to play it." : undefined,
        actions: [{ label: decision.passLabel ?? "Pass", run: () => answer({ pass: true }), primary: true, key: "Space" }],
      };

    case "chooseTargets":
      return {
        title: decision.prompt,
        why: decision.why,
        hint: "Click a highlighted card or player.",
        actions: [
          ...decision.options.slice(0, 6).map((o) => ({ label: o.label, run: () => answer({ optionIds: [o.id] }) })),
          ...(decision.cancellable ? [{ label: "Cancel", run: () => answer({ cancel: true }), key: "Esc" }] : []),
        ],
      };

    case "declareAttackers": {
      const candidates = decision.options.filter((o) => o.cardId);
      const defenders = decision.options.filter((o) => o.playerId);
      const defender = ui.defender ?? defenders[0]?.playerId ?? "";
      const defenderName = defenders.find((d) => d.playerId === defender)?.label ?? "them";
      const attackWith = (ids: string[]) => answer({ attacks: Object.fromEntries(ids.map((id) => [id, defender])) });
      return {
        title: ui.attackers.length ? `Attack ${defenderName} with ${ui.attackers.length}?` : "Attack?",
        why: defenders.length > 1 ? `Attacking ${defenderName}. Click another player to change who.` : decision.why,
        hint: "Click creatures to choose attackers.",
        actions: [
          {
            label: ui.attackers.length ? `Attack with ${ui.attackers.length}` : "Attack with everything",
            run: () => attackWith(ui.attackers.length ? ui.attackers : candidates.map((c) => c.cardId!)),
            primary: true,
            key: "Space",
          },
          ...(ui.attackers.length ? [{ label: "Attack with everything", run: () => attackWith(candidates.map((c) => c.cardId!)), key: "A" }] : []),
          { label: decision.passLabel ?? "Don't attack", run: () => answer({ attacks: {} }) },
        ],
      };
    }

    case "declareBlockers": {
      const pairs = Object.entries(ui.blocks);
      return {
        title: decision.prompt,
        why: pairs.length ? pairs.map(([b, a]) => `${name(b)} blocks ${name(a)}`).join("; ") : decision.why,
        hint: ui.armedBlocker ? `Now click the attacker ${name(ui.armedBlocker)} should block.` : "Click one of your creatures, then the attacker it blocks.",
        actions: [
          { label: pairs.length ? `Block with ${pairs.length}` : "No blocks", run: () => answer({ blocks: ui.blocks }), primary: true, key: "Space" },
          ...(pairs.length ? [{ label: "Clear blocks", run: () => ui.set({ blocks: {}, armedBlocker: null }) }] : []),
        ],
      };
    }

    case "mulligan":
      return {
        title: decision.prompt,
        why: decision.why,
        actions: decision.options.map((o, i) => ({
          label: o.label,
          run: () => answer({ optionIds: [o.id] }),
          primary: i === 0,
          key: i === 0 ? "Space" : undefined,
        })),
      };

    case "chooseCards":
      return {
        title: decision.prompt,
        why: `${ui.picked.length} of ${decision.min} chosen.`,
        hint: "Click cards in your hand.",
        actions: [
          {
            label: "Confirm",
            run: () => answer({ optionIds: ui.picked }),
            primary: true,
            disabled: ui.picked.length < decision.min || ui.picked.length > decision.max,
            key: "Space",
          },
        ],
      };

    default:
      // Modes, abilities, yes/no, colours, numbers: every option shows its full cost.
      return {
        title: decision.prompt,
        why: decision.why ?? (decision.cost ? `Cost: ${describeCost(decision.cost)}` : undefined),
        actions: [
          ...decision.options.map((o) => ({
            label: o.cost ? `${o.label} (${describeCost(o.cost)})${o.warning ? `. ${o.warning}` : ""}` : o.label,
            run: () => answer({ optionIds: [o.id] }),
          })),
          ...(decision.cancellable ? [{ label: "Cancel", run: () => answer({ cancel: true }), key: "Esc" }] : []),
        ],
      };
  }
}

/** Ignores clicks for 300 ms after its label changes, so a double-click never answers the next question. */
function GuardedButton({ action }: { action: Action }) {
  const changedAt = useRef(Date.now());
  const [label, setLabel] = useState(action.label);
  if (label !== action.label) {
    setLabel(action.label);
    changedAt.current = Date.now();
  }
  return (
    <button
      type="button"
      disabled={action.disabled}
      onClick={() => {
        if (Date.now() - changedAt.current < 300) return;
        action.run();
      }}
      className={action.primary ? "btn-brass px-5 py-2.5 text-base" : "btn-quiet"}
    >
      {action.label}
      {action.key && <kbd className="ml-1 rounded bg-black/20 px-1.5 text-[0.65rem] font-normal opacity-70">{action.key}</kbd>}
    </button>
  );
}

/** Space for the main action, A to attack with everything, Esc to cancel. */
function Shortcuts({ actions }: { actions: Action[] }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const key = e.key === " " ? "Space" : e.key === "Escape" ? "Esc" : e.key.toUpperCase();
      const action = actions.find((a) => a.key === key) ?? (key === "A" ? actions.find((a) => a.label === "Attack with everything") : undefined);
      if (action && !action.disabled) {
        e.preventDefault();
        action.run();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);
  return null;
}

function WaitingDots() {
  return (
    <span aria-hidden className="ml-1 inline-flex gap-0.5">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="inline-block h-1 w-1 rounded-full bg-seafoam"
          animate={{ opacity: [0.2, 1, 0.2] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
    </span>
  );
}
