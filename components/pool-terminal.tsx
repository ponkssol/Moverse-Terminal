"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChainMark } from "@/components/chain-mark";
import { CropMarks } from "@/components/crop-marks";
import { NavBar } from "@/components/nav-bar";
import { TokenLogo } from "@/components/token-logo";
import { chainById, type ChainId } from "@/lib/chains";
import type { Candle, PoolDetail, Trade } from "@/lib/detail";
import { feeLabel, pctChange, ratio, usd } from "@/lib/format";
import type { Pool } from "@/lib/types";

const FRAMES = ["5m", "15m", "1h", "4h"] as const;

export function PoolTerminal({ chain, address }: { chain: string; address: string }) {
  const [tf, setTf] = useState<(typeof FRAMES)[number]>("1h");
  const [data, setData] = useState<PoolDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const kick = window.setTimeout(() => {
      setError(null);
      void fetch(`/api/pool/${chain}/${address}?tf=${tf}`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as PoolDetail & { error?: string };
          if (!res.ok) throw new Error(json.error || "Pool lookup failed");
          setData(json);
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Pool lookup failed"));
    }, 0);
    return () => window.clearTimeout(kick);
  }, [chain, address, tf]);

  const info = chainById(chain);
  const pool = data?.pool;

  return (
    <div className="min-h-full">
      <NavBar section="pool" />
      <main className="px-4 py-6 md:px-6">
        <Link href="/explore" className="micro text-quiet hover:text-foreground">
          Explore
        </Link>
        {!pool && !error ? <p className="mt-8 text-quiet">Loading the pool…</p> : null}
        {error ? <p className="mt-8 text-down">{error}</p> : null}
        {pool ? (
          <>
            <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-center gap-3">
                <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} size={40} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[28px] leading-none font-normal tracking-[-0.03em]">{pool.base.symbol}</h1>
                    {info ? <span title={info.name}><ChainMark id={chain as ChainId} size={16} /></span> : null}
                    <span className="micro text-quiet">{pool.dexName}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-quiet">
                    {pool.base.name} · {pool.base.symbol}/{pool.quote.symbol}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="nums text-[32px] leading-none tracking-[-0.04em]">{pool.priceUsd == null ? "n/a" : `$${trim(pool.priceUsd)}`}</p>
                <p className="nums mt-1 text-[13px]">
                  <span className={dir(pool.change1h)}>{pctChange(pool.change1h)} 1h</span>
                  <span className="text-faint"> · </span>
                  <span className={dir(pool.change24h)}>{pctChange(pool.change24h)} 24h</span>
                </p>
              </div>
            </header>

            <section className="mt-6 grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
              <div className="relative border-[0.5px] border-[#a7a79f4d] bg-panel p-3">
                <CropMarks />
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="micro text-faint">Price</p>
                  <div className="inline-flex bg-background p-0.5">
                    {FRAMES.map((frame) => (
                      <button
                        key={frame}
                        type="button"
                        onClick={() => setTf(frame)}
                        className={`h-7 px-2.5 text-[12px] font-medium tracking-[0.04em] uppercase ${tf === frame ? "bg-primary text-primary-foreground" : "text-quiet"}`}
                      >
                        {frame}
                      </button>
                    ))}
                  </div>
                </div>
                <CandleChart candles={data?.candles ?? []} />
              </div>
              <div className="relative border-[0.5px] border-[#a7a79f4d] bg-panel p-4">
                <p className="micro text-faint">LP stats</p>
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  <Stat label="TVL" value={usd(pool.liquidityUsd)} />
                  <Stat label="Vol / liq" value={ratio(pool.volLiq)} />
                  <Stat label="Vol 5m" value={usd(pool.volume5m)} />
                  <Stat label="Vol 1h" value={usd(pool.volume1h)} />
                  <Stat label="Vol 6h" value={usd(pool.volume6h)} />
                  <Stat label="Vol 24h" value={usd(pool.volume24h)} />
                  <Stat label="Fee" value={feeLabel(pool)} />
                  <Stat label="DLMM variable" value={data?.feeVariablePct == null ? "n/a" : `${data.feeVariablePct}%`} />
                  <Stat label="Est. fee 1h" value={usd(pool.estFee1h)} />
                  <Stat label="Est. fee 24h" value={usd(pool.estFee24h)} />
                  <Stat label="Fee APR" value={apr(pool)} />
                  <Stat label="Farmers" value={data?.farmers == null ? "n/a" : String(data.farmers)} />
                </dl>
              </div>
            </section>

            <section className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="border-[0.5px] border-[#a7a79f4d] p-4">
                <p className="micro text-faint">Safety</p>
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  <Stat label="Rug score" value={pool.rugScore == null ? "n/a" : String(Math.round(pool.rugScore))} />
                  <Stat label="Mint / freeze" value={pool.mintAuth === "na" ? "n/a" : `${pool.mintAuth} / ${pool.freezeAuth}`} />
                  <Stat label="Holders" value={data?.holderCount == null ? "n/a" : data.holderCount.toLocaleString()} />
                  <Stat label="Top 10" value={pctOrNa(data?.top10Pct ?? null)} />
                  <Stat label="Dev" value={pctOrNa(data?.devPct ?? null)} />
                  <Stat label="LP locked" value={pctOrNa(data?.lpLockedPct ?? null)} />
                </dl>
                <ul className="mt-4 space-y-2">
                  {(data?.risks.length ? data.risks : [{ name: "No risk list from the free feed", level: "info", description: "" }]).map((risk) => (
                    <li key={risk.name} className="text-[13px] text-quiet">
                      <span className="text-foreground">{risk.level}</span> · {risk.name}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-[0.5px] border-[#a7a79f4d] p-4">
                <p className="micro text-faint">Recent trades</p>
                {data?.trades.length ? (
                  <ul className="mt-3 divide-y divide-[#a7a79f4d]">
                    {data.trades.map((trade, index) => (
                      <TradeRow key={`${trade.tx}-${trade.time}-${index}`} trade={trade} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-[13px] text-quiet">n/a</p>
                )}
              </div>
            </section>

            <section className="mt-3 border-[0.5px] border-[#a7a79f4d] p-4">
              <p className="micro text-faint">Pool</p>
              <p className="nums mt-2 break-all text-[13px]">{pool.address}</p>
              <p className="mt-1 text-[13px] text-quiet">
                Created {pool.createdAt ? new Date(pool.createdAt).toLocaleString() : "n/a"}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                {data?.links.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="text-[13px] text-foreground underline decoration-[#a7a79f4d] underline-offset-4">
                    {link.label}
                  </a>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

function CandleChart({ candles }: { candles: Candle[] }) {
  if (candles.length < 2) return <p className="py-16 text-center text-[13px] text-quiet">n/a</p>;
  const width = 640;
  const height = 280;
  const highs = candles.map((candle) => candle.h);
  const lows = candles.map((candle) => candle.l);
  const max = Math.max(...highs);
  const min = Math.min(...lows);
  const span = max - min || 1;
  const slot = width / candles.length;
  const y = (price: number) => 16 + ((max - price) / span) * (height - 32);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[280px] w-full">
      {candles.map((candle, index) => {
        const up = candle.c >= candle.o;
        const color = up ? "#70d6af" : "#e8695e";
        const x = index * slot + slot / 2;
        return (
          <g key={`${candle.t}-${index}`}>
            <line x1={x} x2={x} y1={y(candle.h)} y2={y(candle.l)} stroke={color} strokeWidth="1" />
            <rect
              x={x - Math.max(1, slot * 0.28)}
              y={y(Math.max(candle.o, candle.c))}
              width={Math.max(2, slot * 0.56)}
              height={Math.max(1, Math.abs(y(candle.o) - y(candle.c)))}
              fill={color}
            />
          </g>
        );
      })}
    </svg>
  );
}

function TradeRow({ trade }: { trade: Trade }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-[12px]">
      <span className={trade.side === "buy" ? "text-up" : trade.side === "sell" ? "text-down" : "text-quiet"}>{trade.side}</span>
      <span className="nums">{usd(trade.usd)}</span>
      <span className="nums text-quiet">{trade.wallet ? `${trade.wallet.slice(0, 4)}…${trade.wallet.slice(-4)}` : "n/a"}</span>
    </li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="micro text-faint">{label}</dt>
      <dd className="nums mt-1 text-[14px]">{value}</dd>
    </div>
  );
}

function apr(pool: Pool) {
  if (pool.estFee24h == null || pool.liquidityUsd == null || pool.liquidityUsd <= 0) return "n/a";
  return `${((pool.estFee24h / pool.liquidityUsd) * 365 * 100).toFixed(0)}%`;
}

function pctOrNa(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  return `${value.toFixed(1)}%`;
}

function trim(value: number) {
  if (value >= 1) return value.toFixed(2);
  if (value >= 0.01) return value.toFixed(4);
  return value.toPrecision(3);
}

function dir(value: number | null) {
  if (value == null || value === 0) return "text-quiet";
  return value > 0 ? "text-up" : "text-down";
}
