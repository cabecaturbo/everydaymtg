import { TableLauncher } from "@/components/home/TableLauncher";
import { FanContentNotice, SiteHeader } from "@/components/ui/SiteChrome";

const RAIL = ["Untap", "Upkeep", "Draw", "Main 1", "Combat", "Main 2", "End"];

export default function Home() {
  return (
    <>
      <SiteHeader current="play" />
      <main className="mx-auto max-w-6xl space-y-10 px-5 py-10">
        <section className="felt relative overflow-hidden rounded-3xl border border-black/40 px-6 py-10 shadow-[inset_0_0_80px_rgba(0,0,0,0.45)] sm:px-10 sm:py-14">
          <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <h1 className="font-display text-5xl font-extrabold leading-[0.95] display-condensed sm:text-6xl">
                Pull up a chair.
              </h1>
              <p className="max-w-[46ch] text-lg text-parchment-dim">
                Commander, Modern and Standard with your friends, right in the browser. Real rules, your own decks, your
                own music, and something to do while you wait.
              </p>
            </div>

            {/* What "your turn" looks like at this table. */}
            <figure aria-label="Preview of the turn coach" className="space-y-3">
              <ol className="flex flex-wrap gap-1 text-xs" aria-hidden>
                {RAIL.map((step) => (
                  <li
                    key={step}
                    className={`rounded-full px-2.5 py-1 ${step === "Main 1" ? "bg-brass font-bold text-walnut-deep" : "bg-black/25 text-parchment-faint"}`}
                  >
                    {step}
                  </li>
                ))}
              </ol>
              <div className="rounded-2xl bg-walnut-deep/90 p-4 shadow-brass">
                <p className="font-display text-2xl font-extrabold text-brass display-condensed">Your turn</p>
                <p className="mt-1 text-parchment">Play a land, then cast anything that glows.</p>
                <div className="mt-3 flex items-center gap-3">
                  <span className="btn-brass pointer-events-none">Go to combat</span>
                  <span className="text-xs text-parchment-faint">Space</span>
                </div>
              </div>
              <figcaption className="text-xs text-parchment-faint">
                Every prompt says what it wants, why, and what it costs.
              </figcaption>
            </figure>
          </div>
        </section>

        <TableLauncher />
      </main>
      <FanContentNotice />
    </>
  );
}
