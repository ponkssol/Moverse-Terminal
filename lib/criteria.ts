import type { ChainId } from "@/lib/chains";
import { CHAINS } from "@/lib/chains";
import type { DexGroup, Pool } from "@/lib/types";

export type SortKey = "vol1h" | "age" | "ratio" | "liq";

export type Filters = {
  ageOn: boolean;
  maxAgeH: number;
  liqOn: boolean;
  minLiq: number;
  ratioOn: boolean;
  minRatio: number;
  volOn: boolean;
  minVol1h: number;
  feeOn: boolean;
  minFeePct: number;
  authOn: boolean;
  dexes: DexGroup[];
  chains: ChainId[];
  query: string;
  passesOnly: boolean;
  sort: SortKey;
};

export const defaultFilters: Filters = {
  ageOn: true,
  maxAgeH: 24,
  liqOn: true,
  minLiq: 50_000,
  ratioOn: true,
  minRatio: 10,
  volOn: true,
  minVol1h: 50_000,
  feeOn: true,
  minFeePct: 0.25,
  authOn: true,
  dexes: [],
  chains: [],
  query: "",
  passesOnly: false,
  sort: "vol1h",
};

export type Checks = {
  age: boolean | null;
  liq: boolean | null;
  ratio: boolean | null;
  vol: boolean | null;
  fee: boolean | null;
  auth: boolean | null;
};

export function ageHours(pool: Pool, now: number): number | null {
  if (pool.createdAt == null) return null;
  return (now - pool.createdAt) / 3_600_000;
}

export function evaluate(pool: Pool, filters: Filters, now: number): Checks {
  const age = ageHours(pool, now);
  return {
    age: filters.ageOn ? age != null && age >= 0 && age < filters.maxAgeH : null,
    liq: filters.liqOn
      ? pool.liquidityUsd != null && pool.liquidityUsd >= filters.minLiq
      : null,
    ratio: filters.ratioOn
      ? pool.volLiq != null && pool.volLiq >= filters.minRatio
      : null,
    vol: filters.volOn
      ? pool.volume1h != null && pool.volume1h >= filters.minVol1h
      : null,
    fee: filters.feeOn ? feePasses(pool, filters.minFeePct) : null,
    auth: filters.authOn ? authPasses(pool) : null,
  };
}

function authPasses(pool: Pool): boolean | null {
  if (pool.mintAuth === "na" && pool.freezeAuth === "na") return null;
  return pool.mintAuth === "revoked" && pool.freezeAuth === "revoked";
}

export function feePasses(pool: Pool, minFeePct: number): boolean {
  if (pool.feeKind === "dlmm") return true;
  if (pool.feePct == null) return false;
  return pool.feePct + 1e-9 >= minFeePct;
}

export function passes(pool: Pool, filters: Filters, now: number): boolean {
  const checks = evaluate(pool, filters, now);
  return Object.values(checks).every((value) => value !== false);
}

export function score(checks: Checks): { ok: number; total: number; pass: boolean } {
  const values = Object.values(checks).filter((value): value is boolean => value !== null);
  const ok = values.filter(Boolean).length;
  return { ok, total: values.length, pass: values.length > 0 && ok === values.length };
}

export function matchesQuery(pool: Pool, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    pool.base.symbol,
    pool.base.name,
    pool.base.mint,
    pool.quote.symbol,
    pool.quote.name,
    pool.address,
    pool.dexName,
    pool.chain,
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(needle);
}

export function matchesDex(pool: Pool, dexes: DexGroup[]): boolean {
  if (dexes.length === 0) return true;
  return dexes.includes(pool.dexGroup);
}

export function matchesChain(pool: Pool, chains: ChainId[]): boolean {
  if (chains.length === 0) return true;
  return chains.includes(pool.chain);
}

export function inView(pool: Pool, filters: Filters, now: number): boolean {
  if (!matchesDex(pool, filters.dexes) || !matchesChain(pool, filters.chains) || !matchesQuery(pool, filters.query)) return false;
  if (filters.passesOnly && !passes(pool, filters, now)) return false;
  return true;
}

export function sortPools(pools: Pool[], filters: Filters, now: number): Pool[] {
  const copy = [...pools];
  copy.sort((a, b) => {
    const ap = passes(a, filters, now) ? 1 : 0;
    const bp = passes(b, filters, now) ? 1 : 0;
    if (ap !== bp) return bp - ap;
    return compare(a, b, filters.sort, now);
  });
  return copy;
}

function compare(a: Pool, b: Pool, sort: SortKey, now: number): number {
  if (sort === "age") {
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  }
  if (sort === "ratio") return (b.volLiq ?? -1) - (a.volLiq ?? -1);
  if (sort === "liq") return (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1);
  return (b.volume1h ?? -1) - (a.volume1h ?? -1) || (now && 0);
}

export const DEXES: { id: DexGroup; label: string }[] = [
  { id: "raydium", label: "Raydium" },
  { id: "meteora", label: "Meteora" },
  { id: "orca", label: "Orca" },
  { id: "pumpswap", label: "PumpSwap" },
  { id: "pumpfun", label: "Pump.fun" },
  { id: "uniswap", label: "Uniswap" },
  { id: "pancake", label: "PancakeSwap" },
  { id: "aerodrome", label: "Aerodrome" },
  { id: "other", label: "Other" },
];

const STORAGE_KEY = "moverse.filters.v1";

export function loadFilters(): Filters {
  if (typeof window === "undefined") return defaultFilters;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultFilters;
    const parsed = JSON.parse(raw) as Partial<Filters>;
    return sanitize(parsed);
  } catch {
    return defaultFilters;
  }
}

export function saveFilters(filters: Filters) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...filters, query: "" }));
}

function sanitize(parsed: Partial<Filters>): Filters {
  const num = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;
  const dexes = Array.isArray(parsed.dexes)
    ? parsed.dexes.filter((id): id is DexGroup =>
        DEXES.some((dex) => dex.id === id),
      )
    : [];
  const chains = Array.isArray(parsed.chains)
    ? parsed.chains.filter((id): id is ChainId => CHAINS.some((chain) => chain.id === id))
    : [];
  const sort: SortKey =
    parsed.sort === "age" || parsed.sort === "ratio" || parsed.sort === "liq" || parsed.sort === "vol1h"
      ? parsed.sort
      : "vol1h";
  return {
    ageOn: bool(parsed.ageOn, true),
    maxAgeH: Math.min(num(parsed.maxAgeH, 24), 24 * 30),
    liqOn: bool(parsed.liqOn, true),
    minLiq: num(parsed.minLiq, 50_000),
    ratioOn: bool(parsed.ratioOn, true),
    minRatio: num(parsed.minRatio, 10),
    volOn: bool(parsed.volOn, true),
    minVol1h: num(parsed.minVol1h, 50_000),
    feeOn: bool(parsed.feeOn, true),
    minFeePct: num(parsed.minFeePct, 0.25),
    authOn: bool(parsed.authOn, true),
    dexes,
    chains,
    query: "",
    passesOnly: bool(parsed.passesOnly, false),
    sort,
  };
}
