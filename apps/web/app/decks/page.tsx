import { DeckImporter } from "@/components/decks/DeckImporter";
import { DeckShelf } from "@/components/decks/DeckShelf";
import { FanContentNotice, SiteHeader } from "@/components/ui/SiteChrome";

export const metadata = { title: "Decks" };

export default function DecksPage() {
  return (
    <>
      <SiteHeader current="decks" />
      <main className="mx-auto max-w-6xl space-y-12 px-5 py-10">
        <DeckImporter />
        <section aria-labelledby="shelf-heading" className="space-y-4">
          <h2 id="shelf-heading" className="text-2xl font-extrabold">
            Your decks
          </h2>
          <DeckShelf />
        </section>
      </main>
      <FanContentNotice />
    </>
  );
}
