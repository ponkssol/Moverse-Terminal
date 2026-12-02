"use client";

import { Copy, ExternalLink, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { Swimmer, SwimmerList } from "@/lib/swimmers";
import type { TokenPoolList, TokenPoolRow } from "@/lib/token-pools";
import { usd } from "@/lib/format";

type SortKey = "tvl" | "volume24h" | "fees24h";
type Tracked = { address: string; label: string };

const SEED: Tracked = { address: "9Y4DMFyfQV67tT5eoekS1sq1efNT4nQrWCdPUh2iRUGS", label: "Wallet" };
const SIDE_DEFAULT = { tracker: 168, pools: 210 };

export function PoolSide({ chain, address, mint }: { chain: string; address: string; mint: string | null }) {
  const router = useRouter();
  const [pools, setPools] = useState<TokenPoolList | null>(null);
  const [poolError, setPoolError] = useState<string | null>(null);
  const [swimmers, setSwimmers] = useState<SwimmerList | null>(null);
  const [swimError, setSwimError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("tvl");
  const [copied, setCopied] = useState("");
  const [tracked, setTracked] = useState<Tracked[]>([SEED]);
  const [sections, setSections] = useState(SIDE_DEFAULT);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const ready = useRef(false);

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

  useEffect(() => {
    const wallets = window.localStorage.getItem("moverse.tracker.v1");
    const sizes = window.localStorage.getItem("moverse.side.v1");
    if (wallets) {
      try {
        const parsed = JSON.parse(wallets) as Tracked[];
        if (Array.isArray(parsed) && parsed.every((item) => item && typeof item.address === "string")) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setTracked(parsed.length ? parsed : [SEED]);
        }
      } catch { /* keep the prefilled wallet */ }
    }
    if (sizes) {
      try {
        const parsed = JSON.parse(sizes) as Partial<typeof SIDE_DEFAULT>;
        setSections({
          tracker: bound(parsed.tracker, 96, 480, SIDE_DEFAULT.tracker),
          pools: bound(parsed.pools, 96, 640, SIDE_DEFAULT.pools),
        });
      } catch { /* keep defaults */ }
    }
    ready.current = true;
  }, []);

  useEffect(() => {
    if (!ready.current) return;
    window.localStorage.setItem("moverse.tracker.v1", JSON.stringify(tracked));
  }, [tracked]);

  useEffect(() => {
    if (!ready.current) return;
    window.localStorage.setItem("moverse.side.v1", JSON.stringify(sections));
  }, [sections]);

  const rows = useMemo(() => {
    const list = [...(pools?.rows ?? [])];
    list.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
    return list;
  }, [pools, sort]);
  const swimmerRows = useMemo(() => {
    return [...(swimmers?.swimmers ?? [])].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  }, [swimmers]);

  const byWallet = useMemo(() => new Map(swimmerRows.map((row) => [row.wallet, row])), [swimmerRows]);
  const trackedValues = tracked.map((item) => byWallet.get(item.address)?.valueUsd).filter((value): value is number => value != null);
  const trackedTotal = trackedValues.length ? trackedValues.reduce((sum, value) => sum + value, 0) : null;

  function track(address: string, label?: string) {
    setTracked((current) => current.some((item) => item.address === address) ? current : [...current, { address, label: label || short(address) }]);
  }

  return (
    <aside className="flex h-full min-h-0 w-full flex-col">
      <section className="flex min-h-0 flex-col overflow-hidden" style={{ height: sections.tracker }}>
        <header className="flex h-6 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] px-2">
          <span className="micro">Tracker ({tracked.length})</span>
          <form className="ml-auto" onSubmit={(event) => { event.preventDefault(); track(draft); setDraft(""); }}>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Add wallet" aria-label="Add wallet" className="h-6 w-28 bg-transparent text-[11px] outline-none placeholder:text-faint" />
          </form>
        </header>
        <div className="grid grid-cols-[1fr_64px_92px_14px] gap-1 px-2 py-0.5 text-faint">
          <span className="micro">Wallet</span>
          <span className="micro text-right">Value</span>
          <span className="micro text-right">Range</span>
          <span className="micro text-center">·</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {tracked.map((item) => {
            const hit = byWallet.get(item.address);
            return (
              <div key={item.address} className="grid grid-cols-[1fr_64px_92px_14px] items-center gap-1 px-2 py-0.5 hover:bg-[#161616]" title={hit ? swimmerTip(hit, false) : `${item.address}\nNo position in this pool`}>
                <span className="flex min-w-0 items-center gap-1">
                  {editing === item.address ? (
                    <input autoFocus defaultValue={item.label} aria-label="Wallet label" className="h-5 w-16 bg-transparent text-[11px] outline-none" onBlur={(event) => { setTracked((current) => current.map((row) => row.address === item.address ? { ...row, label: event.target.value.trim() || short(item.address) } : row)); setEditing(null); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                  ) : (
                    <button type="button" className="truncate text-left text-[11px]" onClick={() => setEditing(item.address)}>{item.label}</button>
                  )}
                  <span className="nums truncate text-[11px] text-quiet">{short(item.address)}</span>
                </span>
                <span className="nums text-right text-[11px]">{hit ? usd(hit.valueUsd) : "—"}</span>
                <span className="nums truncate text-right text-[11px]">{hit ? rangeText(hit) : "—"}</span>
                <span className="flex justify-center">{hit ? <i className={`size-1.5 rounded-full ${hit.inRange ? "bg-up" : "bg-[#85857a]"}`} /> : <span className="text-[11px] text-faint">—</span>}</span>
              </div>
            );
          })}
        </div>
        <div className="flex h-7 items-center justify-between border-t-[0.5px] border-[#a7a79f4d] px-3">
          <span className="micro text-faint">Total</span>
          <span className="nums text-[11px]">{trackedTotal == null ? "—" : usd(trackedTotal)}</span>
        </div>
      </section>
      <HSplit label="Resize tracker" onReset={() => setSections((current) => ({ ...current, tracker: SIDE_DEFAULT.tracker }))} onPointerDown={(event) => dragSection(event, sections.tracker, 1, 96, 480, (tracker) => setSections((current) => ({ ...current, tracker })))} />
      <section className="flex min-h-0 flex-col overflow-hidden border-t-[0.5px] border-[#a7a79f4d]" style={{ height: sections.pools }}>
        <header className="flex h-6 items-center border-b-[0.5px] border-[#a7a79f4d] px-2">
          <span className="micro">Pools{pools ? ` (${rows.length})` : ""}</span>
        </header>
        <div className="grid min-w-[460px] grid-cols-[84px_72px_64px_48px_48px_56px_52px] gap-1 px-2 py-0.5 text-faint">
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
              className={`grid min-w-[460px] grid-cols-[84px_72px_64px_48px_48px_56px_52px] gap-1 px-2 py-0.5 text-left hover:bg-[#161616] ${row.address === address ? "bg-[#1c1c1c] shadow-[inset_2px_0_0_#F5C518]" : ""}`}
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
      <HSplit label="Resize pools" onReset={() => setSections((current) => ({ ...current, pools: SIDE_DEFAULT.pools }))} onPointerDown={(event) => dragSection(event, sections.pools, 1, 96, 640, (poolsHeight) => setSections((current) => ({ ...current, pools: poolsHeight })))} />
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden border-t-[0.5px] border-[#a7a79f4d]">
        <header className="flex h-6 items-center border-b-[0.5px] border-[#a7a79f4d] px-2" title={swimmers?.message}>
          <span className="micro">Swimmers{swimmers?.count != null ? ` (${swimmers.count})` : ""}</span>
        </header>
        <div className="grid grid-cols-[1fr_64px_92px_14px_28px] gap-1 px-2 py-0.5 text-faint">
          <span className="micro">Wallet</span>
          <span className="micro text-right">Value</span>
          <span className="micro text-right">Range</span>
          <span className="micro text-center" title="In range">·</span>
          <span className="micro text-right">Pos</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {!swimmers && !swimError ? <Skeleton rows={5} /> : null}
          {swimError ? <p className="px-3 py-4 text-[12px] text-down">{swimError}</p> : null}
          {swimmers?.status === "na" ? <p className="px-3 py-6 text-center text-[12px] text-faint">{swimmers.message}</p> : null}
          {swimmers?.status === "error" ? <p className="px-3 py-4 text-[12px] text-down">{swimmers.message}</p> : null}
          {swimmers?.status === "ok" && swimmerRows.length === 0 ? <p className="px-3 py-6 text-center text-[12px] text-faint">No positions with liquidity.</p> : null}
          {swimmerRows.map((row) => (
            <div key={row.wallet} title={swimmerTip(row, copied === row.wallet)} className="grid grid-cols-[1fr_64px_92px_14px_28px] items-center gap-1 px-2 py-0.5 hover:bg-[#161616]">
              <span className="flex min-w-0 items-center gap-1">
                <button type="button" aria-label={tracked.some((item) => item.address === row.wallet) ? "Tracked" : "Track wallet"} className={tracked.some((item) => item.address === row.wallet) ? "text-brand" : "text-faint hover:text-foreground"} onClick={() => track(row.wallet)}>
                  <Star size={11} fill={tracked.some((item) => item.address === row.wallet) ? "currentColor" : "none"} />
                </button>
                <span className="nums truncate text-[11px]">{short(row.wallet)}</span>
                <button type="button" aria-label={copied === row.wallet ? "Copied" : "Copy wallet"} className="text-faint hover:text-foreground" onClick={() => { void navigator.clipboard.writeText(row.wallet); setCopied(row.wallet); window.setTimeout(() => setCopied(""), 800); }}>
                  <Copy size={11} />
                </button>
                <a href={`https://solscan.io/account/${row.wallet}`} target="_blank" rel="noreferrer" aria-label="Open wallet on Solscan" className="text-faint hover:text-foreground">
                  <ExternalLink size={11} />
                </a>
              </span>
              <span className="nums text-right text-[11px]">{usd(row.valueUsd)}</span>
              <span className="nums truncate text-right text-[11px]">{rangeText(row)}</span>
              <span className="flex justify-center"><i className={`size-1.5 rounded-full ${row.inRange ? "bg-up" : "bg-[#85857a]"}`} /></span>
              <span className="nums text-right text-[11px]">{row.positions}</span>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}

function bound(value: number | undefined, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function dragSection(event: ReactPointerEvent<HTMLElement>, origin: number, sign: 1 | -1, min: number, max: number, apply: (next: number) => void) {
  event.preventDefault();
  const start = event.clientY;
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => apply(Math.min(max, Math.max(min, origin + sign * (ev.clientY - start))));
  const up = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", up);
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", up);
}

function HSplit({ label, onReset, onPointerDown }: { label: string; onReset: () => void; onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void }) {
  return (
    <div role="separator" aria-orientation="horizontal" aria-label={label} title="Drag to resize. Double-click to reset." onDoubleClick={onReset} onPointerDown={onPointerDown} className="h-1.5 shrink-0 cursor-row-resize hover:bg-[#F5C518]" />
  );
}

function Sort({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`micro text-right ${on ? "text-foreground" : ""}`}>{label}</button>;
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
  return value >= 1 ? value.toFixed(3) : value.toPrecision(3);
}
function rangeText(row: Swimmer) {
  if (row.minPrice == null || row.maxPrice == null) return "n/a";
  return `${fmt(row.minPrice)}–${fmt(row.maxPrice)}`;
}
function swimmerTip(row: Swimmer, copied: boolean) {
  return [
    row.wallet,
    copied ? "Copied" : "Copy or open on Solscan",
    `Value ${full(row.valueUsd)}`,
    `Range ${row.minPrice == null || row.maxPrice == null ? "n/a" : `${row.minPrice} – ${row.maxPrice}`}`,
    row.inRange ? "In range" : "Out of range",
    `Positions ${row.positions}`,
    `Unclaimed fees ${row.feesUsd == null ? "n/a" : full(row.feesUsd)}`,
    "Age n/a",
  ].join("\n");
}
