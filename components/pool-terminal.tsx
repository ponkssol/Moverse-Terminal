"use client";

import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  ExternalLink,
  Shield,
  Star,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChainMark } from "@/components/chain-mark";
import { DlmmForm } from "@/components/dlmm-form";
import { DlmmLeft } from "@/components/dlmm-left";
import { PoolSide } from "@/components/pool-side";
import { Wordmark } from "@/components/mark";
import { TokenLogo } from "@/components/token-logo";
import { CHAINS, chainById, type ChainId } from "@/lib/chains";
import type { Candle, PoolDetail, Trade } from "@/lib/detail";
import { feeLabel, pctChange, ratio, usd } from "@/lib/format";
import type { Pool, RugLevel } from "@/lib/types";
import { cn } from "cn";

const DEFAULT_LAYOUT = { left: 248, side: 300, form: 272, bottom: 140 };

function fitPanes(layout: typeof DEFAULT_LAYOUT, width: number) {
  if (width < 640) return layout;
  const chartMin = width >= 1700 ? 720 : width >= 1280 ? 400 : 320;
  const budget = width - chartMin - 16;
  const sum = layout.left + layout.side + layout.form;
  if (sum <= budget) return layout;
  const scale = budget / sum;
  return {
    ...layout,
    left: Math.max(156, Math.round(layout.left * scale)),
    side: Math.max(176, Math.round(layout.side * scale)),
    form: Math.max(188, Math.round(layout.form * scale)),
  };
}

function clamp(value: number | undefined, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function dragSize(event: ReactPointerEvent<HTMLElement>, origin: number, axis: "x" | "y", sign: 1 | -1, min: number, max: number, apply: (next: number) => void) {
  event.preventDefault();
  const start = axis === "x" ? event.clientX : event.clientY;
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => {
    const now = axis === "x" ? ev.clientX : ev.clientY;
    apply(Math.min(max, Math.max(min, origin + sign * (now - start))));
  };
  const up = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", up);
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", up);
}

function Split({ axis, label, onReset, onPointerDown }: { axis: "x" | "y"; label: string; onReset: () => void; onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void }) {
  return (
    <div
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      title="Drag to resize. Double-click to reset."
      onDoubleClick={onReset}
      onPointerDown={onPointerDown}
      className={axis === "x" ? "z-10 w-1.5 shrink-0 cursor-col-resize hover:bg-[#F5C518] max-lg:hidden" : "z-10 h-1.5 shrink-0 cursor-row-resize hover:bg-[#F5C518]"}
    />
  );
}

const INTERVALS = [
  { group: "Minutes", items: ["1m", "5m", "15m"] },
  { group: "Hours", items: ["1h", "4h"] },
  { group: "Days", items: ["1d"] },
] as const;

type Frame = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
type BottomTab = "positions" | "limits" | "history" | "trades" | "farmers" | "holders" | "safety";

export function PoolTerminal({ chain, address }: { chain: string; address: string }) {
  const router = useRouter();
  const [tf, setTf] = useState<Frame>("15m");
  const [menu, setMenu] = useState(false);
  const [scale, setScale] = useState<"price" | "mcap">("price");
  const [data, setData] = useState<PoolDetail | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<Pool[]>([]);
  const [query, setQuery] = useState("");
  const [chainFilter, setChainFilter] = useState<ChainId | "all">("all");
  const [starredOnly, setStarredOnly] = useState(false);
  const [stars, setStars] = useState<string[]>([]);
  const [collapsed] = useState(false);
  const [tab, setTab] = useState<BottomTab>("positions");
  const [watchOpen, setWatchOpen] = useState(false);
  const [binLines, setBinLines] = useState(true);
  const [range, setRange] = useState<{ min: number; max: number } | null>(null);
  const reportRange = useCallback((next: { min: number; max: number } | null) => setRange(next), []);
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);
  const [viewport, setViewport] = useState(0);
  const layoutReady = useRef(false);
  const [now, setNow] = useState(0);
  const [clock, setClock] = useState("");
  const [refreshed, setRefreshed] = useState("");
  const [side] = useState<"add" | "remove">("add");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const raw = window.localStorage.getItem("moverse.stars");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        // localStorage is only available after mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setStars(parsed.filter((item) => typeof item === "string"));
      }
    } catch {
      setStars([]);
    }
  }, []);

  useEffect(() => {
    const raw = window.localStorage.getItem("moverse.layout.v1");
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<typeof DEFAULT_LAYOUT>;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLayout({
          left: clamp(parsed.left, 156, 520, DEFAULT_LAYOUT.left),
          side: clamp(parsed.side, 176, 680, DEFAULT_LAYOUT.side),
          form: clamp(parsed.form, 188, 520, DEFAULT_LAYOUT.form),
          bottom: clamp(parsed.bottom, 96, 480, DEFAULT_LAYOUT.bottom),
        });
      } catch { /* keep defaults */ }
    }
    layoutReady.current = true;
  }, []);

  useEffect(() => {
    if (!layoutReady.current) return;
    window.localStorage.setItem("moverse.layout.v1", JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    const read = () => setViewport(window.innerWidth);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  const panes = fitPanes(layout, viewport);

  useEffect(() => {
    const tick = () => {
      const label = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
      setNow(Date.now());
      setClock(`${label} UTC+7`);
    };
    const kick = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(kick);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const load = () => {
      void fetch("/api/pools", { cache: "no-store" })
        .then((res) => res.json())
        .then((json: { pools?: Pool[] }) => setBook(json.pools ?? []))
        .catch(() => setBook([]));
    };
    const kick = window.setTimeout(load, 0);
    const id = window.setInterval(load, 60_000);
    return () => {
      window.clearTimeout(kick);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const load = () => {
      setError(null);
      void fetch(`/api/pool/${chain}/${address}?tf=${tf}`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as PoolDetail & { error?: string };
          if (!res.ok) throw new Error(json.error || "Pool lookup failed");
          setData(json);
          setTrades(json.trades);
          if (json.scannedAt) {
            setRefreshed(
              new Intl.DateTimeFormat("en-GB", {
                timeZone: "Asia/Bangkok",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              }).format(new Date(json.scannedAt)),
            );
          }
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Pool lookup failed"));
    };
    const kick = window.setTimeout(load, 0);
    return () => window.clearTimeout(kick);
  }, [chain, address, tf]);

  useEffect(() => {
    const id = window.setInterval(() => {
      void fetch(`/api/pool/${chain}/${address}?part=trades`, { cache: "no-store" })
        .then((res) => res.json())
        .then((json: { trades?: Trade[] }) => {
          if (json.trades) setTrades(json.trades);
        })
        .catch(() => undefined);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [chain, address]);

  const pool = data?.pool;
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return book.filter((row) => {
      if (chainFilter !== "all" && row.chain !== chainFilter) return false;
      if (starredOnly && !stars.includes(`${row.chain}:${row.address}`)) return false;
      if (!needle) return true;
      return [row.base.symbol, row.base.name, row.address, row.dexName, row.chain].join(" ").toLowerCase().includes(needle);
    });
  }, [book, chainFilter, query, starredOnly, stars]);

  const trending = useMemo(
    () => [...book].sort((a, b) => Math.abs(b.change24h ?? 0) - Math.abs(a.change24h ?? 0)).slice(0, 24),
    [book],
  );

  function toggleStar(id: string) {
    setStars((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      window.localStorage.setItem("moverse.stars", JSON.stringify(next));
      return next;
    });
  }

  function openMatch() {
    const hit = list[0];
    if (hit) router.push(`/pool/${hit.chain}/${hit.address}`);
  }

  const liquidityHref = data?.links.find((link) => link.label === "Meteora" || link.label === "Raydium")?.href ?? pool?.url;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-auto">
      <header className="flex h-8 shrink-0 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] bg-[#161616] px-2">
        <Link href="/" aria-label="Moverse home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav className="hidden items-center sm:flex">
          <Link href="/explore" className="px-2 text-[12px] text-quiet hover:text-foreground">Explore</Link>
        </nav>
        <form
          className="mx-auto hidden w-full max-w-md md:block"
          onSubmit={(event) => {
            event.preventDefault();
            openMatch();
          }}
        >
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pools or paste address"
            aria-label="Search pools or paste address"
            className="h-[22px] w-full rounded-full border-[0.5px] border-[#a7a79f4d] bg-[#101010] px-2 text-[12px] outline-none placeholder:text-faint"
          />
        </form>
        <Link href={liquidityHref || "/explore"} className="ml-auto inline-flex h-[22px] items-center bg-primary px-2 text-[11px] font-medium text-primary-foreground">
          {side === "add" ? "Add liquidity" : "Remove liquidity"}
        </Link>
      </header>

      <div className="flex h-7 shrink-0 items-center gap-3 overflow-hidden border-b-[0.5px] border-[#a7a79f4d] px-3">
        <span className="micro shrink-0 text-faint">Trending</span>
        <div className="flex min-w-0 gap-4 overflow-x-auto">
          {trending.map((row) => (
            <Link key={`${row.chain}:${row.address}`} href={`/pool/${row.chain}/${row.address}`} className="flex shrink-0 items-center gap-1.5">
              <TokenLogo src={row.base.logo} symbol={row.base.symbol} size={14} />
              <span className="text-[12px]">{row.base.symbol}</span>
              <span className={cn("nums text-[12px]", dirClass(row.change24h))}>{pctChange(row.change24h)}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden max-lg:block max-lg:overflow-auto">
        <div className="min-w-[156px] overflow-hidden border-r-[0.5px] border-[#a7a79f4d] max-lg:min-w-0 max-lg:!w-full max-lg:!max-w-none max-lg:border-r-0" style={{ flex: "0 1 auto", width: panes.left, maxWidth: panes.left }}>
          <DlmmLeft data={data} now={now} />
        </div>
        <Split axis="x" label="Resize left panel" onReset={() => setLayout((current) => ({ ...current, left: DEFAULT_LAYOUT.left }))} onPointerDown={(event) => dragSize(event, panes.left, "x", 1, 156, 520, (left) => setLayout((current) => ({ ...current, left })))} />
        {watchOpen ? (
        <aside className="fixed inset-y-10 left-0 z-40 flex w-[260px] flex-col border-r-[0.5px] border-[#a7a79f4d] bg-[#101010]">
          <div className="flex h-8 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] px-2">
            <button type="button" className={cn("text-[12px]", !starredOnly ? "text-foreground" : "text-faint")} onClick={() => setStarredOnly(false)}>All</button>
            <button type="button" className={cn("text-[12px]", starredOnly ? "text-foreground" : "text-faint")} onClick={() => setStarredOnly(true)}>Starred</button>
            <button type="button" className="ml-auto text-[11px] text-faint" onClick={() => setWatchOpen(false)} aria-label="Close watchlist">
              Close
            </button>
          </div>
          {!collapsed ? (
            <>
              <div className="flex gap-1 overflow-x-auto px-2 py-1.5">
                <Chip on={chainFilter === "all"} label="All" onClick={() => setChainFilter("all")} />
                {CHAINS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.name}
                    aria-label={item.name}
                    onClick={() => setChainFilter(item.id)}
                    className={cn("grid h-6 w-6 shrink-0 place-items-center border-[0.5px]", chainFilter === item.id ? "border-primary" : "border-[#a7a79f4d]")}
                  >
                    <ChainMark id={item.id} size={14} />
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[1fr_72px_52px] px-2 pb-1 text-faint">
                <span className="micro">Pool</span>
                <span className="micro text-right">Price</span>
                <span className="micro text-right">24h</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto max-lg:max-h-48">
                {list.length === 0 ? <p className="px-3 py-6 text-center text-[12px] text-faint">No pools match.</p> : null}
                {list.map((row) => {
                  const active = row.chain === chain && row.address === address;
                  const id = `${row.chain}:${row.address}`;
                  return (
                    <div
                      key={id}
                      className={cn("grid cursor-pointer grid-cols-[1fr_72px_52px] items-center gap-1 px-2 py-1 hover:bg-[#161616]", active && "bg-[#1c1c1c]")}
                      onClick={() => router.push(`/pool/${row.chain}/${row.address}`)}
                    >
                      <div className="flex min-w-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={stars.includes(id) ? "Unstar pool" : "Star pool"}
                          className={stars.includes(id) ? "text-brand" : "text-faint"}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleStar(id);
                          }}
                        >
                          <Star size={11} fill={stars.includes(id) ? "currentColor" : "none"} />
                        </button>
                        <TokenLogo src={row.base.logo} symbol={row.base.symbol} size={14} />
                        <span className="truncate text-[12px]">{row.base.symbol}</span>
                        <Shield size={11} className={rugClass(row.rugLevel)} />
                      </div>
                      <span className="nums text-right text-[11px]">{price(row.priceUsd)}</span>
                      <span className={cn("nums text-right text-[11px]", dirClass(row.change24h))}>{pctChange(row.change24h)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </aside>
        ) : null}

        <section className="@container flex min-h-0 min-w-[220px] flex-1 flex-col overflow-hidden max-lg:min-h-[520px] max-lg:min-w-0">
          <div className="flex h-7 shrink-0 items-center gap-2 overflow-hidden border-b-[0.5px] border-[#a7a79f4d] px-2">
            <button type="button" className={stars.includes(`${chain}:${address}`) ? "text-brand" : "text-faint"} aria-label="Star this pool" onClick={() => toggleStar(`${chain}:${address}`)}>
              <Star size={13} fill={stars.includes(`${chain}:${address}`) ? "currentColor" : "none"} />
            </button>
            {pool ? <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} size={16} /> : null}
            <span className="truncate text-[12px]">{pool ? `${pool.base.symbol}/${pool.quote.symbol}` : "—"}</span>
            <button type="button" className="text-[11px] text-quiet" onClick={() => setWatchOpen(true)}>Watchlist</button>
            <button
              type="button"
              className="nums text-[11px] text-quiet"
              onClick={() => {
                void navigator.clipboard.writeText(address);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1200);
              }}
            >
              {copied ? "Copied" : short(address)}
            </button>
            {data?.links.slice(0, 2).map((link) => (
              <a key={link.href} href={link.href} target="_blank" rel="noreferrer" aria-label={link.label} title={link.label} className="text-quiet hover:text-foreground">
                <ExternalLink size={12} />
              </a>
            ))}
            {pool && chainById(chain) ? (
              <span className="ml-auto flex items-center gap-1">
                <ChainMark id={chain as ChainId} size={14} />
                <span className="micro text-quiet">{pool.dexName}</span>
              </span>
            ) : null}
          </div>
          <div className="grid shrink-0 grid-cols-4 border-b-[0.5px] border-[#a7a79f4d] @min-[560px]:grid-cols-8">
            <Cell label="1h change" value={pool ? pctChange(pool.change1h) : "—"} className={pool ? dirClass(pool.change1h) : ""} />
            <Cell label="24h change" value={pool ? pctChange(pool.change24h) : "—"} className={pool ? dirClass(pool.change24h) : ""} />
            <Cell label="24h volume" value={usd(pool?.volume24h ?? null)} />
            <Cell label="TVL" value={usd(pool?.liquidityUsd ?? null)} />
            <Cell label="Fee tier" value={pool ? feeLabel(pool) : "—"} />
            <Cell label="Est. APR" value={apr(pool)} />
            <Cell label="Vol/TVL" value={ratio(pool?.volLiq ?? null)} />
            <Cell label="Market cap" value={usd(pool?.marketCapUsd ?? null)} />
          </div>
          <div className="flex h-8 shrink-0 items-center gap-2 border-b-[0.5px] border-[#a7a79f4d] px-2">
            <div className="relative">
              <button type="button" className="h-6 border-[0.5px] border-[#a7a79f4d] px-2 text-[12px]" onClick={() => setMenu((value) => !value)} aria-expanded={menu}>
                {tf}
              </button>
              {menu ? (
                <div className="absolute top-7 left-0 z-30 w-36 border-[0.5px] border-[#a7a79f4d] bg-[#1c1c1c] py-1">
                  {INTERVALS.map((group) => (
                    <div key={group.group}>
                      <p className="micro px-2 py-1 text-faint">{group.group}</p>
                      {group.items.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={cn("block w-full px-2 py-1 text-left text-[12px]", tf === item ? "bg-[#303030] text-foreground" : "text-quiet")}
                          onClick={() => {
                            setTf(item);
                            setMenu(false);
                          }}
                        >
                          {item === "1m" ? "1 minute" : item === "5m" ? "5 minutes" : item === "15m" ? "15 minutes" : item === "1h" ? "1 hour" : item === "4h" ? "4 hours" : "1 day"}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <button type="button" className={cn("h-6 border-[0.5px] px-2 text-[12px]", binLines ? "border-primary text-foreground" : "border-[#a7a79f4d] text-faint")} onClick={() => setBinLines((value) => !value)}>
              Bin lines
            </button>
            <div className="ml-auto inline-flex border-[0.5px] border-[#a7a79f4d]">
              <button type="button" className={cn("h-6 px-2 text-[12px]", scale === "price" ? "bg-primary text-primary-foreground" : "text-quiet")} onClick={() => setScale("price")}>Price</button>
              <button type="button" className={cn("h-6 px-2 text-[12px]", scale === "mcap" ? "bg-primary text-primary-foreground" : "text-quiet")} onClick={() => setScale("mcap")}>MCap</button>
            </div>
          </div>
          <div className="relative min-h-[120px] flex-1 overflow-hidden">
            {data?.candles && data.candles.length > 1 ? <Ohlc candles={data.candles} /> : null}
            {error && !data ? <p className="grid h-full place-items-center px-3 text-[12px] text-down">{error}</p> : null}
            {!data && !error ? <p className="grid h-full place-items-center text-[12px] text-quiet">Loading the pool…</p> : null}
            {data && scale === "mcap" ? (
              <p className="grid h-full place-items-center px-3 text-center text-[12px] text-faint">n/a — the public candle feed is price, not market cap.</p>
            ) : null}
            {data && scale !== "mcap" ? (
              <CandlePane candles={data.candles} lines={binLines ? alignedLines(data.candles, range, data.meteora?.tokenY?.price ?? null) : null} />
            ) : null}
          </div>
          <div className="flex h-7 shrink-0 items-center gap-2 border-t-[0.5px] border-[#a7a79f4d] px-2">
            {["1D", "5D", "1M"].map((label) => (
              <span key={label} className="text-[11px] text-faint">{label}</span>
            ))}
            <span className="ml-auto nums text-[11px] text-quiet">{clock}</span>
          </div>
          <div className="flex shrink-0 flex-col border-t-[0.5px] border-[#a7a79f4d]" style={{ height: panes.bottom }}>
            <Split axis="y" label="Resize lower panel" onReset={() => setLayout((current) => ({ ...current, bottom: DEFAULT_LAYOUT.bottom }))} onPointerDown={(event) => dragSize(event, panes.bottom, "y", -1, 96, 480, (bottom) => setLayout((current) => ({ ...current, bottom })))} />
            <div className="flex h-7 items-center gap-3 border-b-[0.5px] border-[#a7a79f4d] px-3">
              {(["positions", "limits", "history", "trades", "farmers", "holders", "safety"] as const).map((item) => (
                <button key={item} type="button" onClick={() => setTab(item)} className={cn("micro", tab === item ? "text-foreground" : "text-faint")}>
                  {item === "positions" ? "Positions" : item === "limits" ? "Limit orders" : item === "history" ? "History" : item === "trades" ? "Trades" : item}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <BottomPane tab={tab} data={data} trades={trades} now={now} />
            </div>
          </div>
        </section>

        <Split axis="x" label="Resize pools column" onReset={() => setLayout((current) => ({ ...current, side: DEFAULT_LAYOUT.side }))} onPointerDown={(event) => dragSize(event, panes.side, "x", -1, 176, 680, (sideWidth) => setLayout((current) => ({ ...current, side: sideWidth })))} />
        <div className="min-w-[176px] overflow-hidden border-l-[0.5px] border-[#a7a79f4d] max-lg:min-w-0 max-lg:!w-full max-lg:!max-w-none max-lg:border-l-0" style={{ flex: "0 1 auto", width: panes.side, maxWidth: panes.side }}>
          <PoolSide chain={chain} address={address} mint={data?.meteora?.tokenX?.address || pool?.base.mint || null} />
        </div>
        <Split axis="x" label="Resize action panel" onReset={() => setLayout((current) => ({ ...current, form: DEFAULT_LAYOUT.form }))} onPointerDown={(event) => dragSize(event, panes.form, "x", -1, 188, 520, (form) => setLayout((current) => ({ ...current, form })))} />
        <div className="min-w-[188px] overflow-hidden border-l-[0.5px] border-[#a7a79f4d] max-lg:min-w-0 max-lg:!w-full max-lg:!max-w-none max-lg:border-l-0" style={{ flex: "0 1 auto", width: panes.form, maxWidth: panes.form }}>
          <DlmmForm data={data} onRange={reportRange} />
        </div>
      </div>

      <footer className="flex h-6 shrink-0 items-center gap-4 border-t-[0.5px] border-[#a7a79f4d] px-3">
        <span className="flex items-center gap-1 text-[11px] text-quiet"><i className="size-1.5 rounded-full bg-up" /> Data</span>
        <span className="flex items-center gap-1 text-[11px] text-quiet"><i className="size-1.5 rounded-full bg-up" /> Scanner</span>
        <span className="nums text-[11px] text-faint">{refreshed ? `Updated ${refreshed}` : "—"}</span>
        <Link href="/explore" className="ml-auto text-[11px] text-quiet">Explore</Link>
        <a href="https://dexscreener.com" className="text-[11px] text-quiet" target="_blank" rel="noreferrer">DexScreener</a>
      </footer>
    </div>
  );
}

function BottomPane({ tab, data, trades, now }: { tab: BottomTab; data: PoolDetail | null; trades: Trade[]; now: number }) {
  const [history, setHistory] = useState<"positions" | "limits">("positions");
  if (!data) return <p className="grid h-full place-items-center text-[12px] text-faint">Loading…</p>;
  const pool = data.pool;
  if (tab === "positions" || tab === "limits") {
    return (
      <div className="grid h-full place-items-center px-4 text-center">
        <div>
          <p className="text-[12px]">No Wallet Connected</p>
          <p className="mt-1 text-[12px] text-faint">Connect your wallet to view your open {tab === "positions" ? "positions" : "limit orders"}</p>
          <p className="mt-3 inline-flex h-8 items-center bg-primary px-3 text-[12px] font-medium text-primary-foreground">
            {tab === "positions" ? "Create Position" : "Create Limit Order"}
          </p>
        </div>
      </div>
    );
  }
  if (tab === "history") {
    return (
      <div>
        <div className="flex gap-3 border-b-[0.5px] border-[#a7a79f4d] px-3 py-1">
          <button type="button" className={history === "positions" ? "text-foreground" : "text-faint"} onClick={() => setHistory("positions")}>Positions</button>
          <button type="button" className={history === "limits" ? "text-foreground" : "text-faint"} onClick={() => setHistory("limits")}>Limit orders</button>
        </div>
        <p className="grid h-24 place-items-center text-[12px] text-faint">No Wallet Connected</p>
      </div>
    );
  }
  if (tab === "trades") {
    return (
      <div className="min-h-0">
        {trades.length === 0 ? <p className="py-8 text-center text-[12px] text-faint">n/a</p> : null}
        {trades.map((trade, index) => {
          const max = Math.max(...trades.map((row) => row.usd ?? 0), 1);
          const width = Math.max(6, ((trade.usd ?? 0) / max) * 100);
          const buy = trade.side === "buy";
          return (
            <div key={`${trade.tx}-${trade.time}-${index}`} className="relative grid grid-cols-[1fr_80px_90px_48px] px-3 py-1 text-[12px]">
              <span className="absolute inset-y-0 left-0" style={{ width: `${width}%`, background: buy ? "rgba(112,214,175,0.16)" : "rgba(232,105,94,0.16)" }} />
              <span className={cn("nums relative", buy ? "text-up" : "text-down")}>{price(trade.price)}</span>
              <span className="nums relative text-right">{trade.size == null ? "—" : compact(trade.size)}</span>
              <span className="nums relative text-right text-quiet">{trade.wallet ? short(trade.wallet) : "—"}</span>
              <span className="nums relative text-right text-faint">{ageLabel(trade.time, now)}</span>
            </div>
          );
        })}
      </div>
    );
  }
  if (tab === "farmers") {
    return (
      <div className="grid h-full place-items-center px-4 text-center">
        <div>
          <p className="nums text-[18px]">{data.farmers == null ? "n/a" : data.farmers.toLocaleString("en-US")}</p>
          <p className="mt-1 max-w-sm text-[12px] text-faint">
            {pool.feeKind === "dlmm"
              ? "Distinct wallets with a Meteora DLMM position on this pair."
              : "No free per-pool farmer count for this DEX. DLMM pools are counted on Solana."}
          </p>
        </div>
      </div>
    );
  }
  if (tab === "holders") {
    return (
      <div className="px-3 py-2">
        <p className="text-[12px] text-quiet">Holders {data.holderCount == null ? "n/a" : data.holderCount.toLocaleString()} · Top 10 {pctOr(data.top10Pct)} · Dev {pctOr(data.devPct)}</p>
        {data.topHolders.length === 0 ? <p className="py-6 text-center text-[12px] text-faint">No holder list from the free feed.</p> : null}
        <ul>
          {data.topHolders.map((holder) => (
            <li key={holder.address} className="flex justify-between gap-3 py-1 text-[12px]">
              <span className="nums text-quiet">{short(holder.address)}</span>
              <span className="nums">{pctOr(holder.pct)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (tab === "safety") {
    return (
      <div className="grid gap-2 px-3 py-2 text-[12px] sm:grid-cols-2">
        <p>Rug score <span className="nums">{pool.rugScore == null ? "n/a" : Math.round(pool.rugScore)}</span></p>
        <p>Mint / freeze <span className="nums">{pool.mintAuth === "na" ? "n/a" : `${pool.mintAuth} / ${pool.freezeAuth}`}</span></p>
        <p>LP locked <span className="nums">{pctOr(data.lpLockedPct)}</span></p>
        <ul className="sm:col-span-2">
          {(data.risks.length ? data.risks : []).map((risk) => (
            <li key={risk.name} className="text-quiet">{risk.level}: {risk.name}</li>
          ))}
          {!data.risks.length ? <li className="text-faint">No RugCheck or GoPlus risk list.</li> : null}
        </ul>
      </div>
    );
  }
  return (
    <div className="space-y-1 px-3 py-2 text-[12px]">
      <p className="nums break-all">{pool.address}</p>
      <p className="text-quiet">Created {pool.createdAt ? new Date(pool.createdAt).toUTCString() : "n/a"}</p>
      <p className="text-quiet">Fee {feeLabel(pool)}{data.feeVariablePct == null ? "" : ` · variable ${data.feeVariablePct}%`}</p>
      <p className="text-quiet">DEX {pool.dexName} · {pool.chain}</p>
      <div className="flex flex-wrap gap-3 pt-1">
        {data.links.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="text-foreground underline decoration-[#a7a79f4d] underline-offset-2">{link.label}</a>
        ))}
      </div>
    </div>
  );
}

function Ohlc({ candles }: { candles: Candle[] }) {
  const last = candles[candles.length - 1];
  let high = candles[0]?.h ?? 0;
  let low = candles[0]?.l ?? 0;
  for (const candle of candles) {
    if (candle.h > high) high = candle.h;
    if (candle.l < low) low = candle.l;
  }
  return (
    <div className="pointer-events-none absolute inset-x-1 top-1 z-10 truncate text-[10px]">
      <p className="nums truncate text-quiet">
        O {last?.o.toPrecision(4)} H {last?.h.toPrecision(4)} L {last?.l.toPrecision(4)} C {last?.c.toPrecision(4)}
        <span className="text-up">  High {high.toPrecision(4)}</span>
        <span className="text-down">  Low {low.toPrecision(4)}</span>
      </p>
    </div>
  );
}

function CandlePane({ candles, lines }: { candles: Candle[]; lines: { min: number; max: number } | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const chart: IChartApi = createChart(node, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#101010" },
        textColor: "#85857a",
        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(167,167,159,0.12)" },
        horzLines: { color: "rgba(167,167,159,0.12)" },
      },
      rightPriceScale: { borderColor: "rgba(167,167,159,0.25)" },
      timeScale: { borderColor: "rgba(167,167,159,0.25)", timeVisible: true, secondsVisible: false },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#70d6af",
      downColor: "#e8695e",
      borderVisible: false,
      wickUpColor: "#70d6af",
      wickDownColor: "#e8695e",
    });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "right" }, 1);
    const seen = new Set<number>();
    const rows = candles.flatMap((candle) => {
      const time = (candle.t > 1e12 ? Math.floor(candle.t / 1000) : candle.t) as UTCTimestamp;
      if (seen.has(time)) return [];
      seen.add(time);
      return [{ time, open: candle.o, high: candle.h, low: candle.l, close: candle.c, volume: candle.v }];
    }).sort((a, b) => a.time - b.time);
    if (rows.length < 2) {
      chart.remove();
      return;
    }
    series.setData(rows.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    if (lines) {
      series.createPriceLine({ price: lines.min, color: "#F5C518", lineWidth: 1, title: "Min bin" });
      series.createPriceLine({ price: lines.max, color: "#F5C518", lineWidth: 1, title: "Max bin" });
    }
    volume.setData(rows.map((row) => ({
      time: row.time,
      value: row.volume,
      color: row.close >= row.open ? "rgba(112,214,175,0.5)" : "rgba(232,105,94,0.5)",
    })));
    const panes = chart.panes();
    if (panes[1]) panes[1].setHeight(36);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, lines]);
  if (candles.length < 2) return <p className="grid h-full place-items-center text-[12px] text-faint">n/a</p>;
  return <div ref={ref} className="h-full w-full" />;
}

function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("h-6 px-2 text-[11px]", on ? "bg-primary text-primary-foreground" : "text-quiet")}>
      {label}
    </button>
  );
}

function Cell({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0 overflow-hidden border-r-[0.5px] border-[#a7a79f4d] px-1.5 py-0.5">
      <p className="micro truncate text-faint">{label}</p>
      <p className={cn("nums truncate text-[11px]", className)}>{value}</p>
    </div>
  );
}

function alignedLines(
  candles: Candle[],
  range: { min: number; max: number } | null,
  quoteUsd: number | null,
): { min: number; max: number } | null {
  if (!range) return null;
  const close = candles.length ? candles[candles.length - 1].c : null;
  const mid = (range.min + range.max) / 2;
  if (close == null || !(mid > 0)) return range;
  const raw = close / mid;
  if (raw > 0.2 && raw < 5) return range;
  if (quoteUsd != null && quoteUsd > 0) {
    const scaled = mid * quoteUsd;
    const ratio = close / scaled;
    if (scaled > 0 && ratio > 0.2 && ratio < 5) return { min: range.min * quoteUsd, max: range.max * quoteUsd };
  }
  return null;
}

function rugClass(level: RugLevel) {
  if (level === "good") return "text-up";
  if (level === "warn") return "text-brand";
  if (level === "danger") return "text-down";
  return "text-faint";
}

function dirClass(value: number | null) {
  if (value == null || value === 0) return "text-quiet";
  return value > 0 ? "text-up" : "text-down";
}

function price(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (value >= 1) return value.toFixed(2);
  if (value >= 0.01) return value.toFixed(4);
  return value.toPrecision(3);
}

function short(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function compact(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  if (value >= 1) return value.toFixed(2);
  return value.toPrecision(2);
}

function ageLabel(iso: string, now: number) {
  const then = Date.parse(iso);
  if (!then || now <= 0) return "—";
  const seconds = Math.max(0, (now - then) / 1000);
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function apr(pool: Pool | undefined) {
  if (!pool || pool.estFee24h == null || pool.liquidityUsd == null || pool.liquidityUsd <= 0) return "—";
  return `${((pool.estFee24h / pool.liquidityUsd) * 365 * 100).toFixed(0)}%`;
}

function pctOr(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  return `${value.toFixed(1)}%`;
}
