"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { completeSpotifyLogin } from "@/lib/music/spotify";

export default function SpotifyCallback() {
  const [message, setMessage] = useState("Connecting Spotify…");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void completeSpotifyLogin(window.location.search).then((result) => {
      if (result.ok) {
        setMessage("Spotify connected.");
        window.location.replace(result.returnTo);
      } else {
        setFailed(true);
        setMessage(result.message);
      }
    });
  }, []);

  return (
    <main className="felt flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="font-display text-3xl font-extrabold display-condensed">{message}</p>
      {failed && (
        <Link className="btn-quiet" href="/">
          Back to Everyday MTG
        </Link>
      )}
    </main>
  );
}
