"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usd } from "@/lib/format";

type Row = {
  address: string;
  name: string;
  poolType: string;
  feePct: number | null;
  binStep: number | null;
  tvl: number | null;
  activeTvl: number | null;
  activeTvlChange: number | null;
  fees: number | null;
  feesChange: number | null;
  feesActiveTvl: number | null;
  volume: number | null;
  volumeChange: number | null;
  volumeActiveTvl: number | null;
  swaps: number | null;
  traders: number | null;
  totalLps: number | null;
  netDeposits: number | null;
  holders: number | null;
  avgVol: number | null;
  avgFee: number | null;
  volatility: number | null;
  top10: number | null;
  dev: number | null;
  tokenAge: number | null;
  marketCap: number | null;
};

type Preset = { name: string; minMcap: string; minHolders: string; type: string };

export function MeteoraBoard({ now }: { now: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState("24h");
  const [type, setType] = useState("all");
  const [category, setCategory] = useState("All");
  const [open, setOpen] = useState(false);
  const [minMcap, setMinMcap] = useState("");
  const [minHolders, setMinHolders] = useState("");
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetName, setPresetName] = useState("");
  const [stars, setStars] = useState<string[]>([]);

  useEffect(() => {
    const starred = window.localStorage.getItem("moverse.stars");
    if (starred) {
      try {
        const parsed = JSON.parse(starred) as unknown;
        if (Array.isArray(parsed)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setStars(parsed.filter((item) => typeof item === "string"));
        }
      } catch { /* ignore */ }
    }
    const raw = window.localStorage.getItem("moverse.meteora-presets");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Preset[];
      if (Array.isArray(parsed)) setPresets(parsed);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void fetch(`/api/meteora?timeframe=${timeframe}&type=${type}`)
        .then(async (res) => {
          const json = (await res.json()) as { pools?: Row[]; error?: string };
          if (!res.ok) throw new Error(json.error || "Meteora list failed");
          setRows(json.pools ?? []);
          setError(null);
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Meteora list failed"));
    }, 0);
    return () => window.clearTimeout(handle);
  }, [timeframe, type]);

  const view = useMemo(() => {
    const mcap = Number(minMcap);
    const holders = Number(minHolders);
    const filtered = rows.filter((row) => {
      if (category === "Favorites" && !stars.includes(`solana:${row.address}`)) return false;
      if (Number.isFinite(mcap) && mcap > 0 && (row.marketCap ?? 0) < mcap) return false;
      if (Number.isFinite(holders) && holders > 0 && (row.holders ?? 0) < holders) return false;
      if (category === "New Tokens" && row.tokenAge && now > 0 && now - row.tokenAge > 7 * 86400000) return false;
      return true;
    });
    if (category === "Trending") {
      return [...filtered].sort((a, b) => (b.volumeChange ?? -Infinity) - (a.volumeChange ?? -Infinity));
    }
    if (category === "Top Performers") {
      return [...filtered].sort((a, b) => (b.fees ?? -Infinity) - (a.fees ?? -Infinity));
    }
    return filtered;
  }, [rows, minMcap, minHolders, category, now, stars]);

  function savePreset() {
    if (!presetName.trim()) return;
    const next = [...presets, { name: presetName.trim(), minMcap, minHolders, type }];
    setPresets(next);
    window.localStorage.setItem("moverse.meteora-presets", JSON.stringify(next));
    setPresetName("");
  }

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[18px]">Meteora pools</h2>
        {["all", "dlmm", "damm"].map((item) => (
          <button key={item} type="button" className={`h-7 px-2 text-[12px] ${type === item ? "bg-primary text-primary-foreground" : "text-quiet"}`} onClick={() => setType(item)}>
            {item === "all" ? "All" : item === "dlmm" ? "DLMM" : "DAMM V2"}
          </button>
        ))}
        {["30m", "2h", "24h"].map((item) => (
          <button key={item} type="button" className={`h-7 px-2 text-[12px] ${timeframe === item ? "text-foreground" : "text-faint"}`} onClick={() => setTimeframe(item)}>{item}</button>
        ))}
        <button type="button" className="ml-auto h-7 border-[0.5px] border-[#a7a79f4d] px-2 text-[12px]" onClick={() => setOpen((value) => !value)}>
          {open ? "Close filters" : "Filters"}
        </button>
      </div>
      <div className="mt-2 flex gap-3">
        {["All", "Favorites", "Top Performers", "Trending", "New Tokens"].map((item) => (
          <button key={item} type="button" className={`text-[12px] ${category === item ? "text-foreground" : "text-faint"}`} onClick={() => setCategory(item)}>{item}</button>
        ))}
      </div>
      {category === "Favorites" && view.length === 0 ? <p className="mt-2 text-[12px] text-faint">Star a pool on its page. Favorites here are the starred Solana addresses in this Meteora list.</p> : null}
      {open ? (
        <div className="mt-3 grid gap-2 border-[0.5px] border-[#a7a79f4d] p-3 sm:grid-cols-4">
          <label className="text-[12px] text-quiet">Min market cap
            <input value={minMcap} onChange={(event) => setMinMcap(event.target.value)} className="mt-1 h-8 w-full border-[0.5px] border-[#a7a79f4d] bg-transparent px-2 outline-none" />
          </label>
          <label className="text-[12px] text-quiet">Min holders
            <input value={minHolders} onChange={(event) => setMinHolders(event.target.value)} className="mt-1 h-8 w-full border-[0.5px] border-[#a7a79f4d] bg-transparent px-2 outline-none" />
          </label>
          <label className="text-[12px] text-quiet">Preset name
            <input value={presetName} onChange={(event) => setPresetName(event.target.value)} className="mt-1 h-8 w-full border-[0.5px] border-[#a7a79f4d] bg-transparent px-2 outline-none" />
          </label>
          <button type="button" className="h-8 self-end bg-primary px-3 text-[12px] text-primary-foreground" onClick={savePreset}>Save preset</button>
          <div className="sm:col-span-4 flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button key={preset.name} type="button" className="h-7 border-[0.5px] border-[#a7a79f4d] px-2 text-[12px]" onClick={() => { setMinMcap(preset.minMcap); setMinHolders(preset.minHolders); setType(preset.type); }}>
                {preset.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-3 text-[13px] text-down">{error}</p> : null}
      {!rows.length && !error ? <p className="mt-3 text-[13px] text-quiet">Loading Meteora pools…</p> : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[1400px] text-left text-[12px]">
          <thead className="text-faint">
            <tr>
              {["Pool", "Type", "TVL", "Active TVL", "Fees", "Fees/Active", "Volume", "Vol/Active", "Swaps", "Traders", "LPs", "Net deposit", "Holders", "Avg vol/min", "Avg fee/min", "Volatility", "Top 10", "Dev", "Age", "MCap"].map((label) => (
                <th key={label} className="px-2 py-1 font-normal">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((row) => (
              <tr key={row.address} className="border-t-[0.5px] border-[#a7a79f4d]">
                <td className="px-2 py-1"><Link href={`/pool/solana/${row.address}`} className="hover:text-brand">{row.name}</Link></td>
                <td className="px-2 py-1">{row.poolType}{row.binStep ? ` · ${row.binStep}` : ""}</td>
                <td className="nums px-2 py-1">{usd(row.tvl)}</td>
                <td className="nums px-2 py-1">{usd(row.activeTvl)} <span className="text-faint">{pct(row.activeTvlChange)}</span></td>
                <td className="nums px-2 py-1">{usd(row.fees)} <span className="text-faint">{pct(row.feesChange)}</span></td>
                <td className="nums px-2 py-1">{pct(row.feesActiveTvl)}</td>
                <td className="nums px-2 py-1">{usd(row.volume)} <span className="text-faint">{pct(row.volumeChange)}</span></td>
                <td className="nums px-2 py-1">{pct(row.volumeActiveTvl)}</td>
                <td className="nums px-2 py-1">{n(row.swaps)}</td>
                <td className="nums px-2 py-1">{n(row.traders)}</td>
                <td className="nums px-2 py-1">{n(row.totalLps)}</td>
                <td className="nums px-2 py-1">{usd(row.netDeposits)}</td>
                <td className="nums px-2 py-1">{n(row.holders)}</td>
                <td className="nums px-2 py-1">{usd(row.avgVol)}</td>
                <td className="nums px-2 py-1">{usd(row.avgFee)}</td>
                <td className="nums px-2 py-1">{pct(row.volatility)}</td>
                <td className="nums px-2 py-1">{pct(row.top10)}</td>
                <td className="nums px-2 py-1">{pct(row.dev)}</td>
                <td className="nums px-2 py-1">{age(row.tokenAge, now)}</td>
                <td className="nums px-2 py-1">{usd(row.marketCap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function pct(value: number | null) {
  if (value == null) return "n/a";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B%`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M%`;
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}K%`;
  return `${value.toFixed(2)}%`;
}
function n(value: number | null) {
  if (value == null) return "n/a";
  return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
}
function age(created: number | null, now: number) {
  if (!created || now <= 0) return "n/a";
  const ms = created < 1e12 ? created * 1000 : created;
  const days = Math.max(0, (now - ms) / 86400000);
  if (days > 365) return `${Math.floor(days / 365)}y`;
  return `${Math.floor(days)}d`;
}
