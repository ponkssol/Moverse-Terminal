import { CHAINS, chainById, type ChainId } from "@/lib/chains";
import type { Pool, RugLevel, RugRisk } from "@/lib/types";

const UA = "MoverseLP/1.0";
const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const SAFETY_TTL = 20 * 60_000;
const FARMER_TTL = 30 * 60_000;
const DLMM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo";

type Safety = {
  at: number;
  rugScore: number | null;
  rugLevel: RugLevel;
  rugRisks: RugRisk[];
  holderCount: number | null;
  top10Pct: number | null;
  devPct: number | null;
  lpLockedPct: number | null;
};

const safetyCache = new Map<string, Safety>();
const farmerCache = new Map<string, { at: number; n: number | null }>();

export function rugLevelFrom(risks: RugRisk[], score: number | null): RugLevel {
  if (score == null && risks.length === 0) return "na";
  if (risks.some((risk) => risk.level === "danger") || (score != null && score >= 60)) return "danger";
  if (risks.some((risk) => risk.level === "warn") || (score != null && score >= 30)) return "warn";
  return "good";
}

export async function enrichPools(pools: Pool[]) {
  const solana = pools.filter((pool) => pool.chain === "solana");
  const evm = pools.filter((pool) => pool.chain !== "solana");
  await Promise.all([
    enrichSolana(solana),
    enrichEvm(evm),
    enrichFarmers(solana.filter((pool) => pool.feeKind === "dlmm" || pool.labels.includes("DLMM"))),
  ]);
}

async function enrichSolana(pools: Pool[]) {
  const mints = unique(pools.map((pool) => pool.base.mint));
  await mapPool(mints, 4, async (mint) => {
    const hit = safetyCache.get(`solana:${mint}`);
    if (hit && Date.now() - hit.at < SAFETY_TTL) return;
    const summary = await pullJson(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`);
    if (!summary) return;
    const risks = asArray(obj(summary).risks).map(readRisk).filter((risk) => risk.name);
    const score = num(obj(summary).score_normalised);
    safetyCache.set(`solana:${mint}`, {
      at: Date.now(),
      rugScore: score,
      rugLevel: rugLevelFrom(risks, score),
      rugRisks: risks.slice(0, 4),
      holderCount: null,
      top10Pct: null,
      devPct: null,
      lpLockedPct: num(obj(summary).lpLockedPct),
    });
  });
  await mapPool(mints.slice(0, 12), 2, async (mint) => {
    const hit = safetyCache.get(`solana:${mint}`);
    if (hit?.top10Pct != null && Date.now() - hit.at < SAFETY_TTL) return;
    const top = await largestAccounts(mint);
    if (!hit || top == null) return;
    hit.top10Pct = top;
  });
  for (const pool of pools) applySafety(pool, safetyCache.get(`solana:${pool.base.mint}`));
}

async function enrichEvm(pools: Pool[]) {
  const byChain = new Map<ChainId, Pool[]>();
  for (const pool of pools) {
    const list = byChain.get(pool.chain) ?? [];
    list.push(pool);
    byChain.set(pool.chain, list);
  }
  await Promise.all(
    [...byChain.entries()].map(async ([chain, rows]) => {
      const info = chainById(chain);
      if (!info?.goplus) {
        for (const pool of rows) applySafety(pool, null);
        return;
      }
      const missing = unique(rows.map((pool) => pool.base.mint.toLowerCase())).filter((mint) => {
        const hit = safetyCache.get(`${chain}:${mint}`);
        return !hit || Date.now() - hit.at >= SAFETY_TTL;
      });
      for (let i = 0; i < missing.length; i += 10) {
        const batch = missing.slice(i, i + 10);
        const data = await pullJson(
          `https://api.gopluslabs.io/api/v1/token_security/${info.goplus}?contract_addresses=${batch.join(",")}`,
        );
        const result = obj(obj(data).result);
        if (obj(data).code != null && String(obj(data).message || "").includes("not supported")) continue;
        for (const address of batch) {
          const token = obj(result[address] ?? result[address.toLowerCase()]);
          if (!token || Object.keys(token).length === 0) continue;
          const holders = asArray(token.holders).map((row) => num(obj(row).percent)).filter((n): n is number => n != null);
          const top10 = holders.slice(0, 10).reduce((sum, value) => sum + (value <= 1 ? value * 100 : value), 0);
          const lps = asArray(token.lp_holders);
          let locked = 0;
          let seenLp = false;
          for (const row of lps) {
            const pct = num(obj(row).percent);
            if (pct == null) continue;
            seenLp = true;
            const share = pct <= 1 ? pct * 100 : pct;
            if (String(obj(row).is_locked) === "1") locked += share;
          }
          const creator = num(token.creator_percent);
          safetyCache.set(`${chain}:${address}`, {
            at: Date.now(),
            rugScore: null,
            rugLevel: "na",
            rugRisks: [],
            holderCount: int(token.holder_count),
            top10Pct: holders.length ? round(top10) : null,
            devPct: creator == null ? null : round(creator <= 1 ? creator * 100 : creator),
            lpLockedPct: seenLp ? round(locked) : null,
          });
        }
      }
      for (const pool of rows) applySafety(pool, safetyCache.get(`${chain}:${pool.base.mint.toLowerCase()}`));
    }),
  );
}

function applySafety(pool: Pool, safety: Safety | null | undefined) {
  if (!safety) {
    pool.rugLevel = pool.chain === "solana" ? "na" : "na";
    return;
  }
  pool.rugScore = safety.rugScore;
  pool.rugLevel = safety.rugLevel;
  pool.rugRisks = safety.rugRisks;
  pool.holderCount = safety.holderCount;
  pool.top10Pct = safety.top10Pct ?? pool.top10Pct;
  pool.devPct = safety.devPct;
  pool.lpLockedPct = safety.lpLockedPct;
}

async function enrichFarmers(pools: Pool[]) {
  const pending = pools.filter((pool) => {
    const hit = farmerCache.get(pool.address);
    return !hit || Date.now() - hit.at >= FARMER_TTL;
  });
  await mapPool(pending.slice(0, 5), 2, async (pool) => {
    const count = await dlmmFarmers(pool.address);
    farmerCache.set(pool.address, { at: Date.now(), n: count });
  });
  for (const pool of pools) {
    const hit = farmerCache.get(pool.address);
    if (hit && Date.now() - hit.at < FARMER_TTL) pool.farmers = hit.n;
  }
}

export async function dlmmFarmers(pool: string): Promise<number | null> {
  const hit = farmerCache.get(pool);
  if (hit && Date.now() - hit.at < FARMER_TTL) return hit.n;
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getProgramAccounts",
        params: [
          DLMM,
          {
            encoding: "base64",
            dataSlice: { offset: 40, length: 32 },
            filters: [{ memcmp: { offset: 8, bytes: pool } }],
          },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown; error?: unknown };
    if (json.error || !Array.isArray(json.result)) return null;
    const owners = new Set<string>();
    for (const row of json.result) {
      const data = obj(obj(row).account).data;
      const encoded = Array.isArray(data) ? String(data[0] ?? "") : "";
      if (!encoded) continue;
      const bytes = Buffer.from(encoded, "base64");
      if (bytes.length !== 32 || bytes.every((byte) => byte === 0)) continue;
      owners.add(Buffer.from(bytes).toString("hex"));
    }
    const count = owners.size;
    farmerCache.set(pool, { at: Date.now(), n: count });
    return count;
  } catch {
    return null;
  }
}

async function rpc(method: string, params: unknown): Promise<unknown> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { result?: unknown; error?: unknown };
  if (json.error) return null;
  return json.result ?? null;
}

async function largestAccounts(mint: string): Promise<number | null> {
  try {
    const [supplyResult, largestResult] = await Promise.all([
      rpc("getTokenSupply", [mint]),
      rpc("getTokenLargestAccounts", [mint]),
    ]);
    const supply = num(obj(obj(supplyResult).value).uiAmount);
    const rows = asArray(obj(largestResult).value);
    if (supply == null || supply <= 0 || rows.length === 0) return null;
    const top = rows.slice(0, 10).reduce<number>((sum, row) => sum + (num(obj(row).uiAmount) ?? 0), 0);
    return round((top / supply) * 100);
  } catch {
    return null;
  }
}

export async function pullJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": UA },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return obj(await res.json());
  } catch {
    return null;
  }
}

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await fn(current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

function readRisk(value: unknown): RugRisk {
  const row = obj(value);
  return {
    name: str(row.name),
    level: str(row.level) || "info",
    description: str(row.description),
  };
}

function obj(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function int(value: unknown): number | null {
  const parsed = num(value);
  if (parsed == null || parsed < 0) return null;
  return Math.round(parsed);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export const CHAIN_ORDER = CHAINS.map((chain) => chain.id);
