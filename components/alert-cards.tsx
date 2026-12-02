import { CropMarks } from "@/components/crop-marks";
import { TokenLogo } from "@/components/token-logo";
import { ageLabel, feeKindLabel, feeLabel, ratio, usd } from "@/lib/format";
import type { Pool } from "@/lib/types";

export function AlertCards({ pools, now }: { pools: Pool[]; now: number }) {
  return (
    <section className="mt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="micro text-quiet">Clearing every filter · {pools.length}</h2>
      </div>

      {pools.length === 0 ? (
        <div className="relative mt-3 bg-panel px-5 py-8">
          <CropMarks />
          <p className="max-w-xl text-[16px] leading-tight font-normal tracking-[-0.03em] text-foreground">
            Nothing clears every filter.
          </p>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-quiet">
            The table still lists every pool from this scan. Green numbers pass, red numbers miss. Loosen a pill if you want a wider net.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {pools.map((pool) => (
            <article key={pool.address} className="relative bg-panel">
              <span className="absolute inset-x-0 top-0 h-0.5 bg-up" />
              <CropMarks />
              <div className="px-4 pt-4 pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} size={22} />
                    <div className="min-w-0">
                      <h3 className="truncate text-[13px] tracking-[-0.03em] text-foreground">{pool.base.symbol}</h3>
                      <p className="truncate text-[11px] text-quiet">{pool.base.name}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="micro text-foreground">{pool.dexName}</p>
                    <p className="mt-1 text-[12px] text-quiet">
                      {pool.base.symbol}/{pool.quote.symbol}
                    </p>
                  </div>
                </div>

                <p className="nums mt-2 text-[20px] leading-none tracking-[-0.045em] text-up">{ratio(pool.volLiq)}</p>
                <p className="micro mt-2 text-faint">Vol / liq</p>

                <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3">
                  <Stat label="Liq" value={usd(pool.liquidityUsd)} />
                  <Stat label="Vol 1h" value={usd(pool.volume1h)} />
                  <Stat label="Fee" value={feeLabel(pool)} hint={feeKindLabel(pool.feeKind)} />
                  <Stat label="Est. fee" value={usd(pool.estFee24h)} />
                </dl>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="micro text-quiet">
                    {ageLabel(pool.createdAt, now)} · mint revoked · freeze revoked
                  </p>
                  <a
                    href={pool.url}
                    target="_blank"
                    rel="noreferrer"
                    className="micro text-foreground hover:text-quiet"
                  >
                    DexScreener
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string | null }) {
  return (
    <div>
      <dt className="micro text-faint">{label}</dt>
      <dd className="nums mt-0.5 text-[12px] text-foreground">{value}</dd>
      {hint && value !== "DLMM" ? <p className="micro mt-1 text-faint">{hint}</p> : null}
    </div>
  );
}
