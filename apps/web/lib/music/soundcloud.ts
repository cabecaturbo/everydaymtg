"use client";

/**
 * SoundCloud's Widget API: an embedded player we can load, play, pause, seek
 * and turn down from JavaScript, with no API key. Because every browser can
 * be told "play this URL from 1:23", it's how the whole table shares one
 * soundtrack in sync.
 * Docs: https://developers.soundcloud.com/docs/api/html5-widget
 */

export interface SoundCloudWidget {
  bind(event: string, cb: (e?: { currentPosition?: number }) => void): void;
  unbind(event: string): void;
  load(url: string, options?: { auto_play?: boolean; callback?: () => void }): void;
  play(): void;
  pause(): void;
  seekTo(ms: number): void;
  setVolume(volume: number): void;
  getPosition(cb: (ms: number) => void): void;
  isPaused(cb: (paused: boolean) => void): void;
}

declare global {
  interface Window {
    SC?: { Widget: ((el: HTMLIFrameElement) => SoundCloudWidget) & { Events: Record<string, string> } };
  }
}

let apiPromise: Promise<void> | null = null;

export function loadWidgetApi(): Promise<void> {
  if (window.SC?.Widget) return Promise.resolve();
  apiPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://w.soundcloud.com/player/api.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Couldn't load SoundCloud's player."));
    document.body.appendChild(script);
  });
  return apiPromise;
}

export function isSoundCloudUrl(input: string): boolean {
  return /^https?:\/\/(www\.|m\.)?(soundcloud\.com|on\.soundcloud\.com)\/\S+/i.test(input.trim());
}

export function widgetSrc(url: string): string {
  const params = new URLSearchParams({
    url,
    color: "#f0b23c",
    auto_play: "false",
    hide_related: "true",
    show_comments: "false",
    show_user: "true",
    show_reposts: "false",
    visual: "false",
  });
  return `https://w.soundcloud.com/player/?${params}`;
}
