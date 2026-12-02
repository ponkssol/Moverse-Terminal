import { chainById, chainFromDex } from "@/lib/chains";
import { pullJson } from "@/lib/enrich";

export type TokenPoolRow = {
  chain: string;
  address: string;
  dex: string;
  pair: string;
  feePct: number | null;
  binStep: number | null;
  tvl: number | null;
  volume24h: number | null;
  fees24h: number | null;
  feesEstimated: boolean;
  feesTvl: number | null;
};

export type TokenPoolList = {
  rows: TokenPoolRow[];
  meteoraTotal: number | null;
  note: string;
};

const cache = new Map<string, { at: number; value: TokenPoolList }>();
const TTL = 60_000;

export async function loadTokenPools(chainId: string, mint: string): Promise<TokenPoolList> {
  const chain = chainById(chainId);
  const key = `${chainId}:${mint}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  if (!chain || !mint) {
    return { rows: [], meteoraTotal: null, note: "No base mint on this pool." };
  }
  const [dex, meteora] = await Promise.all([
    fetchJson(`https://api.dexscreener.com/token-pairs/v1/${chain.dex}/${mint}`),
    chain.kind === "solana"
      ? pullJson(
          `https://pool-discovery-api.datapi.meteora.ag/pools?query=${mint}&page_size=50&sort_by=${encodeURIComponent("tvl:desc")}`,
        )
      : Promise.resolve(null),
  ]);
  const byAddress = new Map<string, TokenPoolRow>();
  for (const item of asArray(dex)) {
    const row = fromDex(item);
    if (row) byAddress.set(row.address, row);
  }
  const listed = asArray(obj(meteora).data).map(obj);
  for (const item of listed) {
    const x = str(obj(item.token_x).address);
    const y = str(obj(item.token_y).address);
    if (x !== mint && y !== mint) continue;
    const row = fromMeteora(item);
    if (!row) continue;
    const prev = byAddress.get(row.address);
    byAddress.set(row.address, prev ? merge(prev, row) : row);
  }
  const rows = [...byAddress.values()].sort((a, b) => (b.tvl ?? -1) - (a.tvl ?? -1));
  const total = num(obj(meteora).total);
  const value: TokenPoolList = {
    rows,
    meteoraTotal: total,
    note:
      total != null && total > listed.length
        ? `DexScreener returns at most 30 pairs. Meteora lists ${total} pools for this mint; the top ${listed.length} by TVL are included.`
        : "DexScreener pairs merged with Meteora discovery. A fee marked est. is fee × 24h volume.",
  };
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function fetchJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function fromDex(value: unknown): TokenPoolRow | null {
  const row = obj(value);
  const address = str(row.pairAddress);
  const chain = chainFromDex(str(row.chainId));
  if (!address || !chain) return null;
  const base = obj(row.baseToken);
  const quote = obj(row.quoteToken);
  const volume = num(obj(row.volume).h24);
  return {
    chain: chain.id,
    address,
    dex: dexName(str(row.dexId), asArray(row.labels).map(str)),
    pair: `${str(base.symbol) || "?"}-${str(quote.symbol) || "?"}`,
    feePct: null,
    binStep: null,
    tvl: num(obj(row.liquidity).usd),
    volume24h: volume,
    fees24h: null,
    feesEstimated: false,
    feesTvl: null,
  };
}

function fromMeteora(row: Record<string, unknown>): TokenPoolRow | null {
  const address = str(row.pool_address);
  if (!address) return null;
  const x = obj(row.token_x);
  const y = obj(row.token_y);
  const feePct = num(row.fee_pct);
  const volume = num(row.volume);
  const actualFees = num(row.fee);
  const fees = actualFees ?? (feePct != null && volume != null ? (volume * feePct) / 100 : null);
  const tvl = num(row.tvl);
  const type = str(row.pool_type);
  return {
    chain: "solana",
    address,
    dex: type === "dlmm" ? "Meteora DLMM" : type === "damm_v2" ? "Meteora DAMM v2" : type === "damm_v1" || type === "damm" ? "Meteora DAMM v1" : "Meteora",
    pair: str(row.name) || `${str(x.symbol)}-${str(y.symbol)}`,
    feePct,
    binStep: num(obj(row.dlmm_params).bin_step),
    tvl,
    volume24h: volume,
    fees24h: fees,
    feesEstimated: actualFees == null && fees != null,
    feesTvl: fees != null && tvl ? (fees / tvl) * 100 : null,
  };
}

function merge(dex: TokenPoolRow, meta: TokenPoolRow): TokenPoolRow {
  const fees = meta.fees24h ?? (meta.feePct != null && (dex.volume24h ?? meta.volume24h) != null
    ? ((dex.volume24h ?? meta.volume24h)! * meta.feePct) / 100
    : null);
  const estimated = meta.fees24h == null && fees != null;
  const tvl = meta.tvl ?? dex.tvl;
  return {
    ...dex,
    dex: meta.dex,
    pair: meta.pair || dex.pair,
    feePct: meta.feePct,
    binStep: meta.binStep,
    tvl,
    volume24h: meta.volume24h ?? dex.volume24h,
    fees24h: fees,
    feesEstimated: estimated,
    feesTvl: fees != null && tvl ? (fees / tvl) * 100 : null,
  };
}

function dexName(id: string, labels: string[]) {
  const name = id.toLowerCase();
  const label = labels.join(" ").toLowerCase();
  if (name.includes("meteora") && label.includes("dlmm")) return "Meteora DLMM";
  if (name.includes("meteora")) return "Meteora";
  if (name.includes("raydium") && label.includes("clmm")) return "Raydium CLMM";
  if (name.includes("raydium") && label.includes("cpmm")) return "Raydium CPMM";
  if (name.includes("raydium")) return "Raydium";
  if (name.includes("orca")) return "Orca";
  if (name.includes("pump")) return "PumpSwap";
  if (!id) return "DEX";
  return id.slice(0, 1).toUpperCase() + id.slice(1);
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
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
