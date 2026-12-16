import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@everyday/decklist", "@everyday/protocol"],
  // Card images come straight from Scryfall's image servers, untouched, as Scryfall asks.
  images: { unoptimized: true },
};

export default nextConfig;
