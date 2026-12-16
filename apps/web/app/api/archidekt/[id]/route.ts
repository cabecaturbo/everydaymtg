import { NextResponse } from "next/server";

/**
 * Archidekt's deck API is public but doesn't allow other sites to call it
 * from the browser, so the app reads it here, on the server, and hands the
 * JSON to the deck importer.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) {
    return NextResponse.json({ error: "That isn't an Archidekt deck number." }, { status: 400 });
  }
  try {
    const response = await fetch(`https://archidekt.com/api/decks/${id}/`, {
      headers: { Accept: "application/json", "User-Agent": "EverydayMTG/0.1 (private friends table)" },
      next: { revalidate: 300 },
    });
    if (response.status === 404) {
      return NextResponse.json({ error: "No public Archidekt deck with that number." }, { status: 404 });
    }
    if (!response.ok) {
      return NextResponse.json({ error: `Archidekt answered ${response.status}.` }, { status: 502 });
    }
    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json({ error: "Couldn't reach Archidekt." }, { status: 502 });
  }
}
