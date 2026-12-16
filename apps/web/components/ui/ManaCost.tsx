const PIP: Record<string, string> = {
  W: "bg-mana-W text-walnut-deep",
  U: "bg-mana-U text-white",
  B: "bg-mana-B text-walnut-deep",
  R: "bg-mana-R text-white",
  G: "bg-mana-G text-white",
  C: "bg-mana-C text-walnut-deep",
};

/** Renders "{2}{B}{B}" as small mana pips. Hybrid and other symbols fall back to text. */
export function ManaCost({ cost, size = "sm" }: { cost?: string; size?: "sm" | "md" }) {
  if (!cost) return null;
  const symbols = [...cost.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
  const dim = size === "md" ? "h-5 min-w-5 text-xs" : "h-4 min-w-4 text-[0.65rem]";
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Mana cost ${cost}`}>
      {symbols.map((s, i) => (
        <span
          key={i}
          className={`inline-flex items-center justify-center rounded-full px-1 font-bold leading-none shadow-[inset_0_-1px_0_rgba(0,0,0,0.3)] ${dim} ${
            PIP[s] ?? "bg-parchment-dim text-walnut-deep"
          }`}
        >
          {/^[WUBRGC]$/.test(s) ? "" : s}
        </span>
      ))}
    </span>
  );
}
