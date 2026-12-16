"use client";

/**
 * "Connect your Spotify": the Authorization Code flow with PKCE, entirely in
 * the browser, so there's no client secret to keep. Each player signs in to
 * their own account; playback uses the Web Playback SDK (Spotify Premium) and
 * falls back to Spotify's embedded player otherwise.
 *
 * Spotify's rules this follows:
 * - PKCE, not the retired implicit flow.
 * - Redirect URIs must be HTTPS, or a loopback IP such as http://127.0.0.1:3000.
 *   "localhost" is refused, which is why `npm run dev` binds to 127.0.0.1.
 * - New Development Mode apps allow 5 authorised users, added by email in the
 *   app's dashboard (Settings > User Management), and the app owner needs Premium.
 */

export const SPOTIFY_CLIENT_ID = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID ?? "";
const SCOPES = [
  "streaming",
  "user-read-private",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-read-playback-state",
  "user-modify-playback-state",
].join(" ");

const TOKEN_KEY = "everyday-mtg-spotify-token";
const VERIFIER_KEY = "everyday-mtg-spotify-verifier";
const STATE_KEY = "everyday-mtg-spotify-state";
const RETURN_KEY = "everyday-mtg-spotify-return";

interface StoredToken {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export function spotifyConfigured() {
  return SPOTIFY_CLIENT_ID.length > 0;
}

export function redirectUri() {
  return `${window.location.origin}/callback/spotify`;
}

/** Spotify refuses "localhost"; tell the player to use 127.0.0.1 instead. */
export function originProblem(): string | null {
  if (typeof window === "undefined") return null;
  if (window.location.hostname === "localhost") {
    return `Spotify doesn't accept "localhost". Open the app at http://127.0.0.1:${window.location.port || "3000"} instead.`;
  }
  if (window.location.protocol === "http:" && !/^127\.|^\[::1\]$/.test(window.location.hostname)) {
    return "Spotify needs this site on HTTPS to sign in.";
  }
  return null;
}

export async function beginSpotifyLogin() {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search);
  const challenge = await sha256Base64Url(verifier);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: SPOTIFY_CLIENT_ID,
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: challenge,
    redirect_uri: redirectUri(),
    state,
  });
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

/** Called on /callback/spotify. Returns where to send the player next. */
export async function completeSpotifyLogin(search: string): Promise<{ ok: true; returnTo: string } | { ok: false; message: string }> {
  const params = new URLSearchParams(search);
  const error = params.get("error");
  if (error) return { ok: false, message: error === "access_denied" ? "Spotify sign-in was cancelled." : `Spotify said: ${error}.` };
  const code = params.get("code");
  const state = params.get("state");
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  if (!code || !verifier || state !== sessionStorage.getItem(STATE_KEY)) {
    return { ok: false, message: "That sign-in link has expired. Try connecting again." };
  }
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      client_id: SPOTIFY_CLIENT_ID,
      code_verifier: verifier,
    }),
  });
  if (!response.ok) {
    return {
      ok: false,
      message:
        response.status === 400
          ? "Spotify didn't accept the sign-in. If you're not the app's owner, ask them to add your Spotify email under User Management."
          : `Spotify answered ${response.status}.`,
    };
  }
  saveToken(await response.json());
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  return { ok: true, returnTo: sessionStorage.getItem(RETURN_KEY) ?? "/" };
}

export function spotifyConnected(): boolean {
  return Boolean(readToken());
}

export function disconnectSpotify() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function getAccessToken(): Promise<string | null> {
  const token = readToken();
  if (!token) return null;
  if (Date.now() < token.expiresAt - 60_000) return token.accessToken;
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token.refreshToken, client_id: SPOTIFY_CLIENT_ID }),
  });
  if (!response.ok) {
    disconnectSpotify();
    return null;
  }
  const body = await response.json();
  saveToken({ ...body, refresh_token: body.refresh_token ?? token.refreshToken });
  return body.access_token as string;
}

export async function spotifyApi<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const response = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (response.status === 204) return null;
  if (!response.ok) throw new Error(`Spotify ${response.status}`);
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : null;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  uri: string;
  images?: Array<{ url: string }>;
  items?: { total: number };
  tracks?: { total: number };
}

export async function myProfile() {
  return spotifyApi<{ id: string; display_name?: string }>("/me");
}

export async function myPlaylists(): Promise<SpotifyPlaylist[]> {
  const body = await spotifyApi<{ items: SpotifyPlaylist[] }>("/me/playlists?limit=50");
  return body?.items ?? [];
}

export async function playOnDevice(deviceId: string, contextUri: string) {
  await spotifyApi(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
    method: "PUT",
    body: JSON.stringify({ context_uri: contextUri }),
  });
}

/** "https://open.spotify.com/playlist/37i9..." or "spotify:playlist:37i9..." -> embed URL. */
export function spotifyEmbedUrl(input: string): string | null {
  const match = /(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(playlist|album|track|artist)[/:]([A-Za-z0-9]+)/.exec(input.trim());
  if (!match) return null;
  return `https://open.spotify.com/embed/${match[1]}/${match[2]}?theme=0`;
}

// --- Web Playback SDK ---------------------------------------------------------

export interface SpotifyPlayerLike {
  connect(): Promise<boolean>;
  disconnect(): void;
  togglePlay(): Promise<void>;
  nextTrack(): Promise<void>;
  previousTrack(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  addListener(event: string, cb: (payload: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
}

declare global {
  interface Window {
    Spotify?: { Player: new (options: { name: string; getOAuthToken: (cb: (token: string) => void) => void; volume?: number }) => SpotifyPlayerLike };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let sdkPromise: Promise<void> | null = null;

export function loadPlaybackSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  sdkPromise ??= new Promise<void>((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    script.onerror = () => reject(new Error("Couldn't load Spotify's player."));
    document.body.appendChild(script);
  });
  return sdkPromise;
}

// --- helpers ------------------------------------------------------------------------

function readToken(): StoredToken | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null") as StoredToken | null;
  } catch {
    return null;
  }
}

function saveToken(body: { access_token: string; refresh_token: string; expires_in: number }) {
  const token: StoredToken = { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt: Date.now() + body.expires_in * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
}

function randomString(length: number) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => chars[v % chars.length]).join("");
}

async function sha256Base64Url(input: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}
