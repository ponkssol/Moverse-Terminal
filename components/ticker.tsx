"use client";

import { pctChange, dirClass } from "@/lib/format";
import type { Pool } from "@/lib/types";

export function Ticker({ pools }: { pools: Pool[] }) {
  const rows = [...pools]
    .filter((pool) => pool.change1h != null)
    .sort((a, b) => Math.abs(b.change1h ?? 0) - Math.abs(a.change1h ?? 0))
    .slice(0, 18);
  if (rows.length === 0) return null;
  const loop = [...rows, ...rows];

  return (
    <div className="overflow-hidden border-b-[0.5px] border-[#a7a79f4d]">
      <div className="marquee-track">
        {loop.map((pool, index) => (
          <span key={`${pool.address}-${index}`} className="flex items-center gap-1.5 px-2.5 py-1">
            <span className="nums text-[11px] text-foreground">{pool.base.symbol}</span>
            <span className={`nums text-[11px] ${dirClass(pool.change1h)}`}>{pctChange(pool.change1h)}</span>
            <span className="text-faint">/</span>
          </span>
        ))}
      </div>
    </div>
  );
}
