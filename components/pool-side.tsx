"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { SwimmerList } from "@/lib/swimmers";
import type { TokenPoolList, TokenPoolRow } from "@/lib/token-pools";
import { usd } from "@/lib/format";

type SortKey = "tvl" | "volume24h" | "fees24h";

export function PoolSide({ chain, address, mint }: { chain: string; address: string; mint: string | null }) {
  const router = useRouter();
  const [pools, setPools] = useState<TokenPoolList | null>(null);
  const [poolError, setPoolError] = useState<string | null>(null);
  const [swimmers, setSwimmers] = useState<SwimmerList | null>(null);
  const [swimError, setSwimError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("tvl");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (!mint) return;
    const handle = window.setTimeout(() => {
      setPoolError(null);
      void fetch(`/api/pool/${chain}/${address}?part=pools&mint=${mint}`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as TokenPoolList & { error?: string };
          if (!res.ok) throw new Error(json.error || "Pool list failed");
          setPools(json);
        })
        .catch((err: unknown) => setPoolError(err instanceof Error ? err.message : "Pool list failed"));
    }, 0);
    return () => window.clearTimeout(handle);
  }, [chain, address, mint]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSwimError(null);
      setSwimmers(null);
      void fetch(`/api/pool/${chain}/${address}?part=swimmers`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as SwimmerList & { error?: string };
          if (!res.ok) throw new Error(json.error || "Swimmers failed");
          setSwimmers(json);
        })
        .catch((err: unknown) => setSwimError(err instanceof Error ? err.message : "Swimmers failed"));
    }, 0);
    return () => window.clearTimeout(handle);
  }, [chain, address]);

  const rows = useMemo(() => {
    const list = [...(pools?.rows ?? [])];
    list.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
    return list;
  }, [pools, sort]);

  return (
    <aside className="flex w-[400px] shrink-0 flex-col border-l-[0.5px] border-[#a7a79f4d] max-lg:w-full">
      <section className="flex min-h-0 flex-1 flex-col border-b-[0.5px] border-[#a7a79f4d]">
        <header className="flex h-8 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] px-3">
          <span className="micro">Pools</span>
          <span className="nums text-[11px] text-faint">{pools ? rows.length : ""}</span>
        </header>
        <div className="grid min-w-[460px] grid-cols-[84px_72px_64px_48px_48px_56px_52px] gap-1 px-3 py-1 text-faint">
          <span className="micro">DEX</span>
          <span className="micro">Pair</span>
          <span className="micro text-right">Fee</span>
          <Sort label="TVL" on={sort === "tvl"} onClick={() => setSort("tvl")} />
          <Sort label="Vol" on={sort === "volume24h"} onClick={() => setSort("volume24h")} />
          <Sort label="Fees" on={sort === "fees24h"} onClick={() => setSort("fees24h")} />
          <span className="micro text-right">Fees/TVL</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {!pools && !poolError ? <Skeleton rows={6} /> : null}
          {poolError ? <p className="px-3 py-4 text-[12px] text-down">{poolError}</p> : null}
          {pools && rows.length === 0 ? <p className="px-3 py-4 text-[12px] text-faint">n/a</p> : null}
          {rows.map((row) => (
            <button
              key={`${row.chain}:${row.address}`}
              type="button"
              onClick={() => router.push(`/pool/${row.chain}/${row.address}`)}
              className={`grid min-w-[460px] grid-cols-[84px_72px_64px_48px_48px_56px_52px] gap-1 px-3 py-1 text-left hover:bg-[#161616] ${row.address === address ? "bg-[#1c1c1c] shadow-[inset_2px_0_0_#F5C518]" : ""}`}
            >
              <span className="flex min-w-0 items-center gap-1">
                <i className="grid size-4 shrink-0 place-items-center bg-[#1c1c1c] text-[9px] text-brand">{row.dex.slice(0, 1)}</i>
                <span className="truncate text-[11px]">{row.dex.replace("Meteora ", "").replace("Raydium ", "")}</span>
              </span>
              <span className="truncate text-[11px]" title={row.pair}>{row.pair}</span>
              <span className="nums truncate text-right text-[11px]" title={feeTitle(row)}>{feeText(row)}</span>
              <span className="nums text-right text-[11px]" title={full(row.tvl)}>{usd(row.tvl)}</span>
              <span className="nums text-right text-[11px]" title={full(row.volume24h)}>{usd(row.volume24h)}</span>
              <span className="nums text-right text-[11px]" title={row.feesEstimated ? `est. ${full(row.fees24h)}` : full(row.fees24h)}>
                {row.fees24h == null ? "n/a" : `${row.feesEstimated ? "est " : ""}${usd(row.fees24h)}`}
              </span>
              <span className="nums text-right text-[11px]" title={row.feesTvl == null ? "n/a" : `${row.feesTvl}%`}>{row.feesTvl == null ? "n/a" : `${row.feesTvl.toFixed(2)}%`}</span>
            </button>
          ))}
        </div>
        {pools?.note ? <p className="border-t-[0.5px] border-[#a7a79f4d] px-3 py-2 text-[10px] leading-4 text-faint">{pools.note}</p> : null}
      </section>
      <section className="flex min-h-0 flex-1 flex-col">
        <header className="flex h-8 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] px-3">
          <span className="micro">Swimmers{swimmers?.count != null ? ` (${swimmers.count})` : ""}</span>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          {!swimmers && !swimError ? <Skeleton rows={5} /> : null}
          {swimError ? <p className="px-3 py-4 text-[12px] text-down">{swimError}</p> : null}
          {swimmers?.status === "na" ? <p className="px-3 py-6 text-center text-[12px] text-faint">{swimmers.message}</p> : null}
          {swimmers?.status === "error" ? <p className="px-3 py-4 text-[12px] text-down">{swimmers.message}</p> : null}
          {swimmers?.status === "ok" && swimmers.swimmers.length === 0 ? <p className="px-3 py-6 text-center text-[12px] text-faint">No positions with liquidity.</p> : null}
          {swimmers?.swimmers.map((row) => (
            <div key={row.wallet} className="border-b-[0.5px] border-[#a7a79f4d] px-3 py-2">
              <div className="flex h-6 items-center gap-2">
                <a href={`https://solscan.io/account/${row.wallet}`} target="_blank" rel="noreferrer" className="nums text-[12px] underline decoration-[#a7a79f4d] underline-offset-2">{short(row.wallet)}</a>
                <button type="button" className="text-[10px] text-faint" onClick={() => { void navigator.clipboard.writeText(row.wallet); setCopied(row.wallet); window.setTimeout(() => setCopied(""), 800); }}>{copied === row.wallet ? "Copied" : "Copy"}</button>
                <span className={`ml-auto px-1 text-[10px] ${row.inRange ? "text-up" : "text-faint"}`}>{row.inRange ? "In range" : "Out of range"}</span>
              </div>
              <div className="mt-1 grid grid-cols-4 gap-2">
                <Mini label="Positions" value={String(row.positions)} />
                <Mini label="Value" value={usd(row.valueUsd)} title={full(row.valueUsd)} />
                <Mini label="Fees" value={row.feesUsd == null ? "n/a" : usd(row.feesUsd)} title={full(row.feesUsd)} />
                <Mini label="Age" value="n/a" />
              </div>
              <p className="nums mt-1 truncate text-[10px] text-quiet" title={row.minPrice != null && row.maxPrice != null ? `${row.minPrice} – ${row.maxPrice}` : "n/a"}>
                {row.minPrice == null || row.maxPrice == null ? "Range n/a" : `${fmt(row.minPrice)} – ${fmt(row.maxPrice)}`}
              </p>
            </div>
          ))}
        </div>
        {swimmers?.status === "ok" ? <p className="border-t-[0.5px] border-[#a7a79f4d] px-3 py-2 text-[10px] leading-4 text-faint">{swimmers.message}</p> : null}
      </section>
    </aside>
  );
}

function Sort({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`micro text-right ${on ? "text-foreground" : ""}`}>{label}</button>;
}
function Mini({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title}>
      <p className="micro text-faint">{label}</p>
      <p className="nums truncate text-[11px]">{value}</p>
    </div>
  );
}
function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2 px-3 py-2">
      {Array.from({ length: rows }, (_, index) => <div key={index} className="h-8 bg-[#161616]" />)}
    </div>
  );
}
function feeText(row: TokenPoolRow) {
  if (row.feePct == null) return "n/a";
  const fee = row.feePct >= 1 ? row.feePct.toFixed(2) : row.feePct.toFixed(2);
  return row.binStep == null ? `${fee}%` : `${fee}% · ${row.binStep}`;
}
function feeTitle(row: TokenPoolRow) {
  return row.binStep == null ? feeText(row) : `${feeText(row)} bin step`;
}
function full(value: number | null) {
  if (value == null) return "n/a";
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
function short(value: string) {
  return value.length < 12 ? value : `${value.slice(0, 4)}…${value.slice(-4)}`;
}
function fmt(value: number) {
  return value >= 1 ? value.toFixed(4) : value.toPrecision(4);
}
