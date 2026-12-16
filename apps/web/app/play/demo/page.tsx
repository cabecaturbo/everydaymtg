import type { Metadata } from "next";
import { DemoTable } from "./DemoTable";

export const metadata: Metadata = { title: "Practice table" };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ players?: string }> }) {
  const { players } = await searchParams;
  const count = players === "2" ? 2 : players === "3" ? 3 : 4;
  return <DemoTable players={count} />;
}
