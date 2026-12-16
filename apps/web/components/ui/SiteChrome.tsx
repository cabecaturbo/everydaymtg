import Link from "next/link";

export function SiteHeader({ current }: { current?: "play" | "decks" | "arcade" }) {
  const link = (href: string, label: string, key: typeof current) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
        current === key ? "bg-parchment/10 text-parchment" : "text-parchment-dim hover:text-parchment"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <header className="walnut sticky top-0 z-30 border-b border-black/40">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <Link href="/" className="font-display text-xl font-extrabold tracking-tight text-parchment display-condensed">
          Everyday MTG
        </Link>
        <nav className="flex items-center gap-1" aria-label="Main">
          {link("/", "Play", "play")}
          {link("/decks", "Decks", "decks")}
          {link("/arcade", "Mana Dash", "arcade")}
        </nav>
      </div>
    </header>
  );
}

export function FanContentNotice() {
  return (
    <footer className="mx-auto max-w-6xl px-5 py-10 text-xs leading-relaxed text-parchment-faint">
      <p className="max-w-[70ch]">
        Everyday MTG is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards.
        Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card data and
        images are provided by Scryfall.
      </p>
    </footer>
  );
}
