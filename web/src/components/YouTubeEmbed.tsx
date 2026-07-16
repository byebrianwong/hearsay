"use client";

import { useState } from "react";

/**
 * Lazy YouTube embed. Renders a thumbnail + play button; only on click does it mount the
 * privacy-enhanced iframe cued to [startS, endS]. Playback only — no media is ever stored.
 * Embed window per HANDOFF section 12: start = floor(start_ms/1000)-1 (min 0),
 * end = ceil(end_ms/1000)+2 (computed by the caller).
 */
export function YouTubeEmbed({
  videoId,
  startS,
  endS,
  title,
}: {
  videoId: string;
  startS: number;
  endS: number;
  title?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  if (!playing) {
    return (
      <button
        type="button"
        onClick={() => setPlaying(true)}
        aria-label={`Play clip${title ? ` from ${title}` : ""}`}
        className="group relative block aspect-video w-full overflow-hidden rounded-md bg-neutral-900"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumb}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover opacity-80 transition group-hover:opacity-100"
        />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-black/60 transition group-hover:bg-red-600">
            <svg viewBox="0 0 24 24" className="ml-0.5 h-6 w-6 fill-white">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
      </button>
    );
  }

  const src =
    `https://www.youtube-nocookie.com/embed/${videoId}` +
    `?start=${startS}&end=${endS}&autoplay=1&rel=0&modestbranding=1`;

  return (
    <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
      <iframe
        src={src}
        title={title ?? "YouTube clip"}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="h-full w-full"
      />
    </div>
  );
}
