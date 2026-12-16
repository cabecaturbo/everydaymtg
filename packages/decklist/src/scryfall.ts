import type { CardData } from "./types";

/**
 * A small Scryfall client that follows Scryfall's API rules:
 * - about 10 requests a second at most (we space requests 100 ms apart),
 * - cache results (callers can pass a persistent cache),
 * - send an Accept header (and a User-Agent where the runtime allows it),
 * - back off and retry when Scryfall answers 429.
 *
 * Docs: https://scryfall.com/docs/api
 */

export type Identifier =
  | { id: string }
  | { set: string; collector_number: string }
  | { name: string; set: string }
  | { name: string };

export interface RawCard {
  id: string;
  oracle_id?: string;
  name: string;
  layout: string;
  mana_cost?: string;
  cmc?: number;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  colors?: string[];
  color_identity?: string[];
  keywords?: string[];
  legalities?: Record<string, string>;
  set: string;
  set_name?: string;
  collector_number: string;
  rarity?: string;
  artist?: string;
  image_uris?: { small?: string; normal?: string; art_crop?: string };
  card_faces?: Array<{
    name: string;
    mana_cost?: string;
    type_line?: string;
    oracle_text?: string;
    image_uris?: { small?: string; normal?: string; art_crop?: string };
  }>;
}

export interface CardCache {
  get(key: string): CardData | undefined;
  set(key: string, card: CardData): void;
}

export class MemoryCardCache implements CardCache {
  private map = new Map<string, CardData>();
  get(key: string) {
    return this.map.get(key);
  }
  set(key: string, card: CardData) {
    this.map.set(key, card);
  }
}

export interface ScryfallClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Minimum gap between requests. Scryfall asks for 50-100 ms. */
  minIntervalMs?: number;
  /** Sent only where the runtime allows setting it (servers, not browsers). */
  userAgent?: string;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

export const COLLECTION_BATCH_SIZE = 75;

export class ScryfallClient {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly minIntervalMs: number;
  private readonly userAgent?: string;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;
  /** Number of HTTP requests made, for tests and diagnostics. */
  requestCount = 0;

  constructor(options: ScryfallClientOptions = {}) {
    this.fetchImpl = options.fetch ?? ((...args) => fetch(...args));
    this.baseUrl = (options.baseUrl ?? "https://api.scryfall.com").replace(/\/$/, "");
    this.minIntervalMs = options.minIntervalMs ?? 100;
    this.userAgent = options.userAgent;
    this.maxRetries = options.maxRetries ?? 3;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** POST /cards/collection, split into batches of 75 identifiers. */
  async collection(identifiers: Identifier[]): Promise<{ found: RawCard[]; notFound: Identifier[] }> {
    const found: RawCard[] = [];
    const notFound: Identifier[] = [];
    for (let i = 0; i < identifiers.length; i += COLLECTION_BATCH_SIZE) {
      const batch = identifiers.slice(i, i + COLLECTION_BATCH_SIZE);
      const body = await this.request<{ data?: RawCard[]; not_found?: Identifier[] }>("/cards/collection", {
        method: "POST",
        body: JSON.stringify({ identifiers: batch }),
      });
      if (body?.data) found.push(...body.data);
      if (body?.not_found) notFound.push(...body.not_found);
    }
    return { found, notFound };
  }

  /** GET /cards/named?fuzzy= : Scryfall's best single guess for a misspelled name. */
  async fuzzy(name: string): Promise<RawCard | null> {
    return this.request<RawCard>(`/cards/named?fuzzy=${encodeURIComponent(name)}`, { method: "GET" }, true);
  }

  /** GET /cards/autocomplete?q= : up to 20 card names that start like the query. */
  async autocomplete(query: string): Promise<string[]> {
    if (query.trim().length < 2) return [];
    const body = await this.request<{ data?: string[] }>(
      `/cards/autocomplete?q=${encodeURIComponent(query)}`,
      { method: "GET" },
      true,
    );
    return body?.data ?? [];
  }

  private request<T>(path: string, init: RequestInit, allowNotFound = false): Promise<T | null> {
    const run = async (): Promise<T | null> => {
      for (let attempt = 0; ; attempt++) {
        const wait = this.lastRequestAt + this.minIntervalMs - Date.now();
        if (wait > 0) await this.sleep(wait);
        this.lastRequestAt = Date.now();
        this.requestCount++;
        const headers: Record<string, string> = { Accept: "application/json" };
        if (init.method === "POST") headers["Content-Type"] = "application/json";
        if (this.userAgent && typeof window === "undefined") headers["User-Agent"] = this.userAgent;
        const response = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });
        if (response.status === 429 && attempt < this.maxRetries) {
          const retryAfter = Number(response.headers.get("Retry-After") ?? "1");
          await this.sleep(Math.max(1, retryAfter) * 1000 * (attempt + 1));
          continue;
        }
        if (response.status === 404 && allowNotFound) return null;
        if (!response.ok) {
          throw new ScryfallError(`Scryfall answered ${response.status} for ${path}`, response.status);
        }
        return (await response.json()) as T;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

export class ScryfallError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ScryfallError";
  }
}

export function toCardData(raw: RawCard): CardData {
  const firstFace = raw.card_faces?.[0];
  const images = raw.image_uris ?? firstFace?.image_uris;
  return {
    id: raw.id,
    oracleId: raw.oracle_id,
    name: raw.name,
    layout: raw.layout,
    manaCost: raw.mana_cost ?? firstFace?.mana_cost,
    cmc: raw.cmc ?? 0,
    typeLine: raw.type_line ?? firstFace?.type_line ?? "",
    oracleText: raw.oracle_text ?? raw.card_faces?.map((f) => f.oracle_text).filter(Boolean).join("\n//\n"),
    power: raw.power,
    toughness: raw.toughness,
    loyalty: raw.loyalty,
    colors: raw.colors,
    colorIdentity: raw.color_identity ?? [],
    keywords: raw.keywords ?? [],
    legalities: raw.legalities ?? {},
    set: raw.set,
    setName: raw.set_name,
    collectorNumber: raw.collector_number,
    rarity: raw.rarity,
    artist: raw.artist,
    imageNormal: images?.normal,
    imageSmall: images?.small,
    imageArtCrop: images?.art_crop,
    faces: raw.card_faces?.map((f) => ({
      name: f.name,
      manaCost: f.mana_cost,
      typeLine: f.type_line,
      oracleText: f.oracle_text,
      imageNormal: f.image_uris?.normal,
      imageSmall: f.image_uris?.small,
    })),
  };
}
