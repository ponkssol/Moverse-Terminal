"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChainMark } from "@/components/chain-mark";
import { CropMarks } from "@/components/crop-marks";
import { NavBar } from "@/components/nav-bar";
import { Ticker } from "@/components/ticker";
import { CHAINS } from "@/lib/chains";
import { usd } from "@/lib/format";
import type { ScanResult } from "@/lib/types";

const CRITERIA = [
  ["Age", "Younger than 24 hours, so the pool is still early."],
  ["Liquidity", "At least $50k sitting in the pool."],
  ["Volume", "24h volume at least 10× liquidity, and $50k in the last hour."],
  ["Fee", "Tier of 0.25% or more, or any Meteora DLMM."],
  ["Authority", "On Solana, mint and freeze authority both revoked. EVM shows n/a."],
];

export function Landing() {
  const [data, setData] = useState<ScanResult | null>(null);

  useEffect(() => {
    const kick = window.setTimeout(() => {
      void fetch("/api/pools", { cache: "no-store" })
        .then((res) => res.json())
        .then((json: ScanResult) => setData(json))
        .catch(() => setData(null));
    }, 0);
    return () => window.clearTimeout(kick);
  }, []);

  const passing = data?.pools.filter((pool) => pool.feeKind !== "unknown" && (pool.liquidityUsd ?? 0) >= 50_000).length;
  const volume = data?.pools.reduce((sum, pool) => sum + (pool.volume1h ?? 0), 0) ?? 0;

  return (
    <div className="min-h-full">
      <NavBar />
      {data ? <Ticker pools={data.pools} /> : <div className="h-9 border-b-[0.5px] border-[#a7a79f4d]" />}
      <main>
        <section className="grid min-h-[calc(100vh-104px)] lg:grid-cols-2">
          <div className="relative flex flex-col justify-center px-5 py-16 md:px-10">
            <CropMarks />
            <p className="micro text-quiet">LP scanner · seven chains</p>
            <h1 className="mt-4 max-w-xl text-[44px] leading-[0.92] font-normal tracking-[-0.045em] text-foreground sm:text-[64px]">
              Find the fee
              <br />
              before the crowd.
            </h1>
            <p className="mt-5 max-w-md text-[16px] leading-relaxed text-quiet">
              Moverse watches new and trending pools for liquidity that is already busy, young, and paying a real fee. Built for people who provide liquidity, not for the chart-chasers.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/explore" className="inline-flex h-11 items-center bg-primary px-5 text-[14px] font-medium text-primary-foreground">
                Open explore
              </Link>
              <span className="micro text-faint">Public feeds. No API keys.</span>
            </div>
          </div>
          <div className="relative border-t-[0.5px] border-[#a7a79f4d] bg-panel px-5 py-10 lg:border-t-0 lg:border-l-[0.5px] md:px-10">
            <CropMarks />
            <p className="micro text-faint">Live scan</p>
            <div className="mt-6 grid grid-cols-2 gap-px bg-[#a7a79f4d]">
              <Stat label="Pools in view" value={data ? String(data.pools.length) : "—"} />
              <Stat label="Busy and liquid" value={data ? String(passing ?? 0) : "—"} />
              <Stat label="1h volume" value={data ? usd(volume) : "—"} />
              <Stat label="Chains with data" value={data ? String(data.chains.filter((chain) => chain.status === "ok").length) : "—"} />
            </div>
            <p className="mt-6 max-w-sm text-[13px] leading-relaxed text-quiet">
              The explore table keeps every scanned pool. Green clears a filter. Red misses it. A row opens the farming terminal.
            </p>
          </div>
        </section>

        <section className="grid border-t-[0.5px] border-[#a7a79f4d] md:grid-cols-3">
          <article className="border-b-[0.5px] border-[#a7a79f4d] px-5 py-8 md:border-r-[0.5px] md:border-b-0 md:px-8">
            <p className="micro text-faint">01</p>
            <h2 className="mt-3 text-[28px] leading-none font-normal tracking-[-0.03em]">What it tracks</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-quiet">
              New pools and trending pools from GeckoTerminal, plus DexScreener profiles and boosts. Solana fees and mint authority are read from mainnet. Other chains use the fee printed by the market feed.
            </p>
          </article>
          <article className="border-b-[0.5px] border-[#a7a79f4d] px-5 py-8 md:border-r-[0.5px] md:border-b-0 md:px-8">
            <p className="micro text-faint">02</p>
            <h2 className="mt-3 text-[28px] leading-none font-normal tracking-[-0.03em]">Default criteria</h2>
            <ul className="mt-4 space-y-3">
              {CRITERIA.map(([title, copy]) => (
                <li key={title}>
                  <p className="text-[14px] text-foreground">{title}</p>
                  <p className="text-[13px] leading-relaxed text-quiet">{copy}</p>
                </li>
              ))}
            </ul>
          </article>
          <article className="px-5 py-8 md:px-8">
            <p className="micro text-faint">03</p>
            <h2 className="mt-3 text-[28px] leading-none font-normal tracking-[-0.03em]">Chains</h2>
            <ul className="mt-4 space-y-2">
              {CHAINS.map((chain) => {
                const status = data?.chains.find((row) => row.id === chain.id);
                return (
                  <li key={chain.id} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-[14px]">
                      <ChainMark id={chain.id} size={14} />
                      {chain.name}
                    </span>
                    <span className="micro text-faint">{status ? (status.status === "ok" ? `${status.pools} pools` : "no data yet") : "…"}</span>
                  </li>
                );
              })}
            </ul>
          </article>
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-panel px-4 py-4">
      <p className="micro text-faint">{label}</p>
      <p className="nums mt-2 text-[28px] leading-none tracking-[-0.04em]">{value}</p>
    </div>
  );
}
