import type { Metadata } from "next";
import { Leaderboard } from "@/components/minigame/Leaderboard";
import { ManaDash } from "@/components/minigame/ManaDash";
import { FanContentNotice, SiteHeader } from "@/components/ui/SiteChrome";

export const metadata: Metadata = { title: "Mana Dash · Everyday MTG" };

export default function ArcadePage() {
  return (
    <div className="walnut min-h-dvh">
      <SiteHeader />
      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <h1 className="font-pixel text-3xl text-brass">Mana Dash</h1>
          <p className="max-w-prose text-parchment-dim">
            The game you play while someone else takes their turn. At the table it lives in the side panel and pauses the
            second it&apos;s your move.
          </p>
          <div className="felt rounded-2xl p-3 shadow-lift">
            <ManaDash autoFocus />
          </div>
        </div>
        <aside className="rounded-2xl bg-black/20 p-4">
          <Leaderboard limit={15} />
        </aside>
      </main>
      <FanContentNotice />
    </div>
  );
}
