import type { Metadata } from "next";
import { LiveTable } from "./LiveTable";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  return { title: `Table ${code}` };
}

export default async function TablePage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ deck?: string; format?: string }>;
}) {
  const [{ code }, { deck, format }] = await Promise.all([params, searchParams]);
  const known = format === "commander" || format === "modern" || format === "standard" ? format : undefined;
  return <LiveTable code={code} deckId={deck} format={known} />;
}
