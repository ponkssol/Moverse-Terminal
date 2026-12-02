"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCards } from "@/components/alert-cards";
import { CropMarks } from "@/components/crop-marks";
import { Filters } from "@/components/filters";
import { Kpis } from "@/components/kpis";
import { NavBar } from "@/components/nav-bar";
import { PoolTable } from "@/components/pool-table";
import { Ticker } from "@/components/ticker";
import {
  defaultFilters,
  inView,
  loadFilters,
  passes,
  saveFilters,
  sortPools,
  type Filters as FilterState,
  type SortKey,
} from "@/lib/criteria";
import { feeLabel, ratio } from "@/lib/format";
import { ding, notifyPool, primeAudio } from "@/lib/notify";
import type { ScanResult } from "@/lib/types";

export function Dashboard() {
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [data, setData] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "refreshing">("loading");
  const [now, setNow] = useState(0);
  const [alertsOn, setAlertsOn] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const filtersRef = useRef(filters);
  const alertsRef = useRef(alertsOn);
  const primed = useRef(false);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    filtersRef.current = filters;
    alertsRef.current = alertsOn;
  }, [filters, alertsOn]);

  const load = useCallback(async (fresh: boolean) => {
    setPhase((current) => (current === "loading" && !fresh ? "loading" : "refreshing"));
    try {
      const res = await fetch(fresh ? "/api/pools?fresh=1" : "/api/pools", { cache: "no-store" });
      const json = (await res.json()) as ScanResult & { error?: string };
      if (!res.ok) throw new Error(json.error || `Scan failed (${res.status})`);
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setPhase("ready");
    }
  }, []);

  useEffect(() => {
    const stored = loadFilters();
    const alerts = window.localStorage.getItem("moverse.alerts") === "1";
    const perm: NotificationPermission | "unsupported" =
      typeof Notification === "undefined" ? "unsupported" : Notification.permission;
    // Preferences live in localStorage, which the server render cannot see.
    /* eslint-disable react-hooks/set-state-in-effect */
    setFilters(stored);
    setAlertsOn(alerts);
    setPermission(perm);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    saveFilters(filters);
  }, [filters]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const kick = window.setTimeout(() => {
      tick();
      void load(false);
    }, 0);
    const clock = window.setInterval(tick, 1000);
    const poll = window.setInterval(() => void load(false), 60_000);
    return () => {
      window.clearTimeout(kick);
      window.clearInterval(clock);
      window.clearInterval(poll);
    };
  }, [load]);

  useEffect(() => {
    if (!data) return;
    const current = filtersRef.current;
    const clearing = data.pools.filter(
      (pool) => passes(pool, current, Date.now()) && inView(pool, { ...current, passesOnly: false }, Date.now()),
    );
    const ids = new Set(clearing.map((pool) => pool.address));
    if (!primed.current) {
      seen.current = ids;
      primed.current = true;
      return;
    }
    const fresh = clearing.filter((pool) => !seen.current.has(pool.address));
    seen.current = ids;
    if (!alertsRef.current || fresh.length === 0) return;
    ding();
    for (const pool of fresh.slice(0, 3)) {
      notifyPool(
        `${pool.base.symbol} cleared`,
        `${pool.dexName} · ${ratio(pool.volLiq)} vol/liq · fee ${feeLabel(pool)}`,
        pool.url,
      );
    }
  }, [data]);

  const view = useMemo(() => {
    const pools = data?.pools ?? [];
    const visible = pools.filter((pool) => inView(pool, filters, now));
    const clearing = pools.filter(
      (pool) => passes(pool, filters, now) && inView(pool, { ...filters, passesOnly: false }, now),
    );
    const ranked = sortPools(visible, filters, now);
    const ratioPool = visible.filter((pool) => (pool.liquidityUsd ?? 0) >= 10_000);
    const ratioSource = ratioPool.length > 0 ? ratioPool : visible;
    const topRatio = ratioSource.reduce<number | null>((best, pool) => {
      if (pool.volLiq == null) return best;
      return best == null || pool.volLiq > best ? pool.volLiq : best;
    }, null);
    const volume1h = visible.reduce((sum, pool) => sum + (pool.volume1h ?? 0), 0);
    return { visible: ranked, clearing, topRatio, volume1h };
  }, [data, filters, now]);

  async function onAlerts(next: boolean) {
    setAlertsOn(next);
    window.localStorage.setItem("moverse.alerts", next ? "1" : "0");
    if (!next) return;
    primeAudio();
    if (typeof Notification === "undefined") {
      setPermission("unsupported");
      return;
    }
    if (Notification.permission === "default") {
      const result = await Notification.requestPermission();
      setPermission(result);
      return;
    }
    setPermission(Notification.permission);
  }

  const alertNote =
    !alertsOn
      ? null
      : permission === "granted"
        ? "Sound and a browser notification when a new pool clears."
        : permission === "denied"
          ? "Notifications are blocked in the browser. A sound still plays."
          : permission === "unsupported"
            ? "This browser has no notifications. A sound still plays."
            : "Allow notifications if the browser asks. A sound plays either way.";

  return (
    <div className="relative min-h-full">
      <div className="pointer-events-none fixed inset-3 z-30 hidden md:block">
        <CropMarks inset="0px" />
      </div>
      <NavBar
        query={filters.query}
        onQuery={(query) => setFilters((current) => ({ ...current, query }))}
        poolCount={data?.pools.length ?? null}
        scanning={phase !== "ready"}
        onScan={() => void load(true)}
        alertsOn={alertsOn}
        onAlerts={(value) => void onAlerts(value)}
        alertNote={alertNote}
      />
      {data ? <Ticker pools={data.pools} /> : <div className="h-9 border-b-[0.5px] border-[#a7a79f4d]" />}

      <main className="px-4 pt-8 pb-16 md:px-6 md:pt-12">
        <p className="micro text-quiet">Personal LP scanner · Solana mainnet</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-6">
          <h1 className="max-w-3xl text-[42px] leading-[0.92] font-normal tracking-[-0.045em] text-foreground sm:text-[56px] lg:text-[68px]">
            Pools that pay
            <br />
            to sit.
          </h1>
          <p className="max-w-sm text-[15px] leading-relaxed text-quiet">
            Young liquidity, heavy volume, a fee tier you can actually underwrite. Mint and freeze authority are read from mainnet.
          </p>
        </div>
        <p className="micro mt-5 text-faint">
          {phase === "refreshing" ? "Scanning · " : ""}
          Refreshes every 60s · public feeds only
        </p>

        {error && !data ? (
          <div className="relative mt-8 bg-panel px-5 py-8">
            <CropMarks />
            <p className="text-[28px] leading-tight font-normal tracking-[-0.03em]">The scan did not come back.</p>
            <p className="mt-2 max-w-lg text-sm text-quiet">{error}</p>
            <button
              type="button"
              onClick={() => void load(true)}
              className="mt-6 h-10 bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Scan again
            </button>
          </div>
        ) : null}

        {data && now > 0 ? (
          <>
            {error ? <p className="micro mt-4 text-down">{error}. Showing the last good scan.</p> : null}
            {alertNote ? <p className="mt-3 text-[13px] text-quiet">{alertNote}</p> : null}
            {data.warnings.length > 0 ? (
              <ul className="mt-4 space-y-1">
                {data.warnings.map((warning) => (
                  <li key={warning} className="text-[13px] text-quiet">
                    {warning}
                  </li>
                ))}
              </ul>
            ) : null}
            <Kpis
              passing={view.clearing.length}
              topRatio={view.topRatio}
              volume1h={view.volume1h}
              scannedAt={data.scannedAt}
              now={now}
            />
            <Filters
              filters={filters}
              onChange={setFilters}
              query={filters.query}
              onQuery={(query) => setFilters((current) => ({ ...current, query }))}
            />
            <AlertCards pools={view.clearing} now={now} />
            <PoolTable
              pools={view.visible}
              filters={filters}
              now={now}
              onSort={(sort: SortKey) => setFilters((current) => ({ ...current, sort }))}
            />
            <Sources sources={data.sources} durationMs={data.durationMs} />
          </>
        ) : error && !data ? null : (
          <Skeleton />
        )}
      </main>
    </div>
  );
}

function Sources({
  sources,
  durationMs,
}: {
  sources: ScanResult["sources"];
  durationMs: number;
}) {
  const items = [
    ["GeckoTerminal", sources.gecko],
    ["DexScreener", sources.dexscreener],
    ["Solana RPC", sources.rpc],
  ] as const;
  return (
    <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t-[0.5px] border-[#a7a79f4d] pt-4">
      <p className="micro text-faint">Moverse · no API keys · {Math.max(1, Math.round(durationMs / 100) / 10)}s scan</p>
      <ul className="flex flex-wrap gap-4">
        {items.map(([name, ok]) => (
          <li key={name} className="flex items-center gap-2">
            <span className={`size-1.5 rounded-full ${ok ? "bg-up" : "bg-down"}`} />
            <span className="micro text-quiet">{name}</span>
          </li>
        ))}
      </ul>
    </footer>
  );
}

function Skeleton() {
  return (
    <div className="mt-8 space-y-3" aria-hidden>
      <div className="grid grid-cols-2 gap-px bg-[#a7a79f4d] lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 bg-panel" />
        ))}
      </div>
      <div className="h-8 w-2/3 bg-panel" />
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="h-12 bg-panel" />
      ))}
    </div>
  );
}
