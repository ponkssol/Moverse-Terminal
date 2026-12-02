"use client";

import { useState } from "react";

export function TokenLogo({ src, symbol, size = 28 }: { src: string | null; symbol: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const letter = (symbol || "?").replace(/[^a-z0-9]/gi, "").slice(0, 1).toUpperCase() || "?";
  const style = { width: size, height: size };

  if (!src || failed) {
    return (
      <span
        style={style}
        className="grid shrink-0 place-items-center rounded-full bg-surface text-[11px] text-foreground"
      >
        {letter}
      </span>
    );
  }

  return (
    // Logos are served from whichever CDN the market feed points at.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={style}
      className="shrink-0 rounded-full bg-surface object-cover"
      onError={() => setFailed(true)}
    />
  );
}
