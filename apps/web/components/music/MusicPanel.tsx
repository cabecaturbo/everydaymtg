"use client";

import { useEffect, useRef, useState } from "react";
import { useGame } from "@/lib/game/store";
import { isSoundCloudUrl, loadWidgetApi, widgetSrc, type SoundCloudWidget } from "@/lib/music/soundcloud";
import {
  beginSpotifyLogin,
  disconnectSpotify,
  getAccessToken,
  loadPlaybackSdk,
  myPlaylists,
  myProfile,
  originProblem,
  playOnDevice,
  spotifyConfigured,
  spotifyConnected,
  spotifyEmbedUrl,
  type SpotifyPlayerLike,
  type SpotifyPlaylist,
} from "@/lib/music/spotify";
import { useSettings } from "@/lib/settings";
import { onDuck } from "@/lib/sound";

export function MusicPanel() {
  const [source, setSource] = useState<"spotify" | "soundcloud">("spotify");
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div role="tablist" aria-label="Music source" className="flex gap-1 rounded-lg bg-black/20 p-1">
        {(
          [
            ["spotify", "Spotify"],
            ["soundcloud", "SoundCloud"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={source === id}
            onClick={() => setSource(id)}
            className={`flex-1 rounded-md py-1 text-sm ${source === id ? "bg-parchment/90 text-walnut-deep" : "text-parchment-dim"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={source === "spotify" ? "" : "hidden"}>
        <SpotifyMusic />
      </div>
      <div className={source === "soundcloud" ? "" : "hidden"}>
        <SoundCloudMusic />
      </div>
    </div>
  );
}

// --- Spotify -----------------------------------------------------------------------

function SpotifyMusic() {
  const volume = useSettings((s) => s.musicVolume);
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<{ title: string; artist: string; art?: string; paused: boolean } | null>(null);
  const [embed, setEmbed] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const player = useRef<SpotifyPlayerLike | null>(null);
  const configured = spotifyConfigured();
  const problem = typeof window === "undefined" ? null : originProblem();

  useEffect(() => {
    if (!configured || !spotifyConnected()) return;
    setConnected(true);
    let cancelled = false;
    (async () => {
      try {
        const [profile, lists] = await Promise.all([myProfile(), myPlaylists()]);
        if (cancelled) return;
        setName(profile?.display_name ?? profile?.id ?? null);
        setPlaylists(lists);
        await loadPlaybackSdk();
        if (cancelled || !window.Spotify) return;
        const p = new window.Spotify.Player({
          name: "Everyday MTG",
          getOAuthToken: (cb) => void getAccessToken().then((t) => t && cb(t)),
          volume,
        });
        p.addListener("ready", ({ device_id }) => setDeviceId(device_id));
        p.addListener("not_ready", () => setDeviceId(null));
        p.addListener("account_error", () =>
          setNote("Playing here needs Spotify Premium. Pick a playlist and it plays in Spotify's embedded player instead."),
        );
        p.addListener("authentication_error", () => setNote("Spotify signed you out. Connect again."));
        p.addListener("player_state_changed", (state) => {
          const track = state?.track_window?.current_track;
          if (!track) return;
          setNowPlaying({
            title: track.name,
            artist: track.artists?.map((a: { name: string }) => a.name).join(", ") ?? "",
            art: track.album?.images?.[0]?.url,
            paused: state.paused,
          });
        });
        await p.connect();
        player.current = p;
      } catch {
        if (!cancelled) setNote("Couldn't reach Spotify. Check your connection and try again.");
      }
    })();
    return () => {
      cancelled = true;
      player.current?.disconnect();
      player.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  useEffect(() => {
    void player.current?.setVolume(volume);
  }, [volume]);

  useEffect(
    () =>
      onDuck((ducked) => {
        void player.current?.setVolume(ducked ? volume * 0.35 : volume);
      }),
    [volume],
  );

  async function playPlaylist(p: SpotifyPlaylist) {
    if (deviceId) {
      try {
        await playOnDevice(deviceId, p.uri);
        setEmbed(null);
        return;
      } catch {
        // Fall through to the embed.
      }
    }
    setEmbed(spotifyEmbedUrl(p.uri));
  }

  return (
    <div className="space-y-3 text-sm">
      {!configured ? (
        <SetupNote />
      ) : !connected ? (
        <div className="space-y-2">
          <p className="text-parchment-dim">Connect your own Spotify to play your playlists while you play.</p>
          {problem ? (
            <p className="rounded-md bg-brass/10 p-2 text-brass">{problem}</p>
          ) : (
            <button className="btn-brass w-full" onClick={() => void beginSpotifyLogin()}>
              Connect Spotify
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <span className="text-parchment-dim">Connected{name ? ` as ${name}` : ""}</span>
            <button
              className="btn-ghost px-2 py-1 text-xs"
              onClick={() => {
                player.current?.disconnect();
                disconnectSpotify();
                setConnected(false);
                setPlaylists([]);
                setNowPlaying(null);
              }}
            >
              Disconnect
            </button>
          </div>
          {nowPlaying && (
            <div className="flex items-center gap-3 rounded-lg bg-black/25 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {nowPlaying.art && <img src={nowPlaying.art} alt="" className="h-12 w-12 rounded" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{nowPlaying.title}</p>
                <p className="truncate text-xs text-parchment-dim">{nowPlaying.artist}</p>
              </div>
              <div className="flex gap-1">
                <button className="btn-ghost px-2 py-1" aria-label="Previous track" onClick={() => void player.current?.previousTrack()}>
                  ‹
                </button>
                <button className="btn-quiet px-2 py-1" onClick={() => void player.current?.togglePlay()}>
                  {nowPlaying.paused ? "Play" : "Pause"}
                </button>
                <button className="btn-ghost px-2 py-1" aria-label="Next track" onClick={() => void player.current?.nextTrack()}>
                  ›
                </button>
              </div>
            </div>
          )}
          <VolumeSlider />
          {note && <p className="rounded-md bg-brass/10 p-2 text-brass">{note}</p>}
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {playlists.map((p) => (
              <li key={p.id}>
                <button className="flex w-full items-center gap-2 rounded-md p-1.5 text-left hover:bg-parchment/5" onClick={() => void playPlaylist(p)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.images?.[0]?.url ? <img src={p.images[0].url} alt="" className="h-9 w-9 rounded" /> : <span className="h-9 w-9 rounded bg-black/30" />}
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-xs text-parchment-faint">{p.items?.total ?? p.tracks?.total ?? ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const url = spotifyEmbedUrl(link);
          setEmbed(url);
          setNote(url ? null : "That doesn't look like a Spotify playlist, album or track link.");
        }}
      >
        <label htmlFor="spotify-link" className="text-xs text-parchment-dim">
          Or paste a Spotify link (no sign-in needed)
        </label>
        <div className="flex gap-2">
          <input id="spotify-link" className="field py-1.5 text-sm" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://open.spotify.com/playlist/…" />
          <button className="btn-quiet py-1.5" type="submit">
            Open
          </button>
        </div>
      </form>
      {embed && (
        <iframe
          title="Spotify player"
          src={embed}
          className="h-[352px] w-full rounded-xl"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
        />
      )}
    </div>
  );
}

function SetupNote() {
  return (
    <div className="space-y-2 rounded-lg bg-black/20 p-3 text-parchment-dim">
      <p className="font-bold text-parchment">Spotify isn't set up yet</p>
      <ol className="list-decimal space-y-1 pl-4 text-xs">
        <li>Create an app at developer.spotify.com (the owner needs Premium).</li>
        <li>Add the redirect URI http://127.0.0.1:3000/callback/spotify, plus your live site's /callback/spotify.</li>
        <li>Add each friend's Spotify email under User Management (up to 5).</li>
        <li>Put the client ID in NEXT_PUBLIC_SPOTIFY_CLIENT_ID and restart.</li>
      </ol>
      <p className="text-xs">You can still paste a Spotify link below to play it in the embedded player.</p>
    </div>
  );
}

// --- SoundCloud --------------------------------------------------------------------

function SoundCloudMusic() {
  const shared = useGame((s) => s.music);
  const snapshot = useGame((s) => s.snapshot);
  const shareMusic = useGame((s) => s.shareMusic);
  const volume = useSettings((s) => s.musicVolume);
  const [url, setUrl] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const widget = useRef<SoundCloudWidget | null>(null);
  const applyingRemote = useRef(false);

  // Hook the widget up once the iframe exists.
  useEffect(() => {
    if (!current || !frame.current) return;
    let cancelled = false;
    void loadWidgetApi()
      .then(() => {
        if (cancelled || !frame.current || !window.SC) return;
        const w = window.SC.Widget(frame.current);
        widget.current = w;
        w.bind("ready", () => w.setVolume(volume * 100));
        const broadcast = (playing: boolean) => {
          if (applyingRemote.current) return;
          w.getPosition((ms) =>
            shareMusic({ provider: "soundcloud", url: current, playing, positionMs: ms, at: Date.now(), sharedBy: snapshot?.you ?? "" }),
          );
        };
        w.bind("play", () => broadcast(true));
        w.bind("pause", () => broadcast(false));
      })
      .catch(() => setError("Couldn't load SoundCloud's player."));
    return () => {
      cancelled = true;
      widget.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // Follow whatever someone else shared: same track, same position.
  useEffect(() => {
    if (!shared || shared.provider !== "soundcloud" || shared.sharedBy === snapshot?.you) return;
    if (shared.url !== current) {
      setCurrent(shared.url);
      return;
    }
    const w = widget.current;
    if (!w) return;
    applyingRemote.current = true;
    w.seekTo(shared.positionMs + (shared.playing ? Date.now() - shared.at : 0));
    if (shared.playing) w.play();
    else w.pause();
    setTimeout(() => (applyingRemote.current = false), 400);
  }, [shared, current, snapshot?.you]);

  useEffect(() => widget.current?.setVolume(volume * 100), [volume]);
  useEffect(() => onDuck((ducked) => widget.current?.setVolume((ducked ? volume * 0.5 : volume) * 100)), [volume]);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-parchment-dim">Paste a SoundCloud track or playlist. Everyone at the table hears it, in sync.</p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isSoundCloudUrl(url)) {
            setError("That isn't a SoundCloud link.");
            return;
          }
          setError(null);
          setCurrent(url.trim());
          shareMusic({ provider: "soundcloud", url: url.trim(), playing: false, positionMs: 0, at: Date.now(), sharedBy: snapshot?.you ?? "" });
        }}
      >
        <label htmlFor="sc-link" className="sr-only">
          SoundCloud link
        </label>
        <input id="sc-link" className="field py-1.5 text-sm" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://soundcloud.com/…" />
        <button className="btn-quiet py-1.5" type="submit">
          Share
        </button>
      </form>
      {error && <p className="text-brass">{error}</p>}
      <VolumeSlider />
      {current && (
        <iframe ref={frame} title="SoundCloud player" src={widgetSrc(current)} className="h-[166px] w-full rounded-xl" allow="autoplay" loading="lazy" />
      )}
    </div>
  );
}

function VolumeSlider() {
  const volume = useSettings((s) => s.musicVolume);
  const set = useSettings((s) => s.set);
  return (
    <label className="flex items-center gap-3 text-xs text-parchment-dim">
      Music volume
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        onChange={(e) => set({ musicVolume: Number(e.target.value) })}
        className="flex-1 accent-[#F0B23C]"
      />
    </label>
  );
}
