import { pullJson } from "@/lib/enrich";

export type BinBar = { binId: number; price: number; x: number; y: number };
export type VolumeDay = { t: number; volume: number };

export type MeteoraToken = {
  address: string;
  symbol: string;
  name: string;
  holders: number | null;
  marketCap: number | null;
  fdv: number | null;
  supply: number | null;
  price: number | null;
  top10Pct: number | null;
  devPct: number | null;
  freeze: boolean | null;
  mintAuth: boolean | null;
  createdAt: number | null;
};

export type MeteoraPool = {
  address: string;
  name: string;
  poolType: string;
  price: number | null;
  priceChangePct: number | null;
  tvl: number | null;
  reserveX: number | null;
  reserveY: number | null;
  shareX: number | null;
  shareY: number | null;
  fees24h: number | null;
  fees24hChange: number | null;
  feesTvl: number | null;
  feesTvlChange: number | null;
  binStep: number | null;
  baseFeePct: number | null;
  dynamicFeePct: number | null;
  totalFeePct: number | null;
  maxFeePct: number | null;
  protocolFeePct: number | null;
  feeMode: string | null;
  volume24h: number | null;
  volumeDays: VolumeDay[];
  activeTvl: number | null;
  activeTvlChange: number | null;
  feesActiveTvl: number | null;
  feesActiveTvlChange: number | null;
  volumeActiveTvl: number | null;
  volumeActiveTvlChange: number | null;
  totalLps: number | null;
  totalLpsChange: number | null;
  newLps: number | null;
  newLpsChange: number | null;
  positionsCreated: number | null;
  positionsCreatedChange: number | null;
  openPositions: number | null;
  inRangePositions: number | null;
  inRangeChange: number | null;
  avgFeePerMin: number | null;
  avgVolPerMin: number | null;
  traders: number | null;
  tradersChange: number | null;
  swaps: number | null;
  swapsChange: number | null;
  netDeposits: number | null;
  volatility: number | null;
  tokenX: MeteoraToken | null;
  tokenY: MeteoraToken | null;
  bins: BinBar[];
  activeBinId: number | null;
};

const UA = "MoverseLP/1.0";

export async function loadMeteoraPool(address: string, timeframe = "24h"): Promise<MeteoraPool | null> {
  const [listed, core, ohlcv, bins] = await Promise.all([
    pullJson(`https://pool-discovery-api.datapi.meteora.ag/pools?query=${address}&page_size=1&timeframe=${timeframe}`),
    pullJson(`https://dlmm.datapi.meteora.ag/pools/${address}`),
    pullJson(`https://dlmm.datapi.meteora.ag/pools/${address}/ohlcv?interval=1d`),
    loadBins(address, 36),
  ]);
  const row = asArray(obj(listed).data).map(obj).find((item) => str(item.pool_address) === address) ?? null;
  if (!row && !core) return null;
  const tokenX = tokenOf(obj(row?.token_x));
  const tokenY = tokenOf(obj(row?.token_y));
  const rx = num(obj(core).token_x_amount);
  const ry = num(obj(core).token_y_amount);
  const px = tokenX?.price ?? num(obj(core).current_price);
  const py = tokenY?.price ?? 1;
  const vx = rx != null && px != null ? rx * px : null;
  const vy = ry != null && py != null ? ry * py : null;
  const total = vx != null && vy != null ? vx + vy : null;
  const base = num(obj(obj(core).pool_config).base_fee_pct) ?? num(row?.fee_pct);
  const dynamic = num(obj(core).dynamic_fee_pct) ?? num(row?.dynamic_fee_pct);
  const totalFee = base != null && dynamic != null ? base + dynamic : base;
  const protocolShare = num(obj(obj(core).pool_config).protocol_fee_pct);
  const protocol = totalFee != null && protocolShare != null ? (totalFee * protocolShare) / 100 : null;
  const maxFee = num(obj(obj(core).pool_config).max_fee_pct);
  const days = asArray(obj(ohlcv).data).map((item) => ({
    t: num(obj(item).timestamp) ?? 0,
    volume: num(obj(item).volume) ?? 0,
  }));
  return {
    address,
    name: str(row?.name) || str(obj(core).name) || "Pool",
    poolType: str(row?.pool_type) || "dlmm",
    price: num(row?.pool_price) ?? num(obj(core).current_price),
    priceChangePct: num(row?.pool_price_change_pct),
    tvl: num(row?.tvl) ?? num(obj(core).tvl),
    reserveX: rx,
    reserveY: ry,
    shareX: total && vx != null ? (vx / total) * 100 : null,
    shareY: total && vy != null ? (vy / total) * 100 : null,
    fees24h: num(row?.fee) ?? num(obj(obj(core).fees)["24h"]),
    fees24hChange: num(row?.fee_change_pct),
    feesTvl: num(row?.fee_tvl_ratio) ?? num(obj(obj(core).fee_tvl_ratio)["24h"]),
    feesTvlChange: num(row?.fee_tvl_ratio_change_pct),
    binStep: num(obj(row?.dlmm_params).bin_step) ?? num(obj(obj(core).pool_config).bin_step),
    baseFeePct: base,
    dynamicFeePct: dynamic,
    totalFeePct: totalFee,
    maxFeePct: maxFee != null && maxFee > 0 ? maxFee : null,
    protocolFeePct: protocol,
    feeMode: str(obj(row?.dlmm_params).collect_fee_mode) || null,
    volume24h: num(row?.volume) ?? num(obj(obj(core).volume)["24h"]),
    volumeDays: days,
    activeTvl: num(row?.active_tvl),
    activeTvlChange: num(row?.active_tvl_change_pct),
    feesActiveTvl: num(row?.fee_active_tvl_ratio),
    feesActiveTvlChange: num(row?.fee_active_tvl_ratio_change_pct),
    volumeActiveTvl: num(row?.volume_active_tvl_ratio),
    volumeActiveTvlChange: num(row?.volume_active_tvl_ratio_change_pct),
    totalLps: num(row?.total_lps),
    totalLpsChange: num(row?.total_lps_change_pct),
    newLps: num(row?.unique_lps),
    newLpsChange: num(row?.unique_lps_change_pct),
    positionsCreated: num(row?.positions_created),
    positionsCreatedChange: num(row?.positions_created_change_pct),
    openPositions: num(row?.open_positions),
    inRangePositions: num(row?.active_positions),
    inRangeChange: num(row?.active_positions_pct),
    avgFeePerMin: num(row?.avg_fee),
    avgVolPerMin: num(row?.avg_volume),
    traders: num(row?.unique_traders),
    tradersChange: num(row?.unique_traders_change_pct),
    swaps: num(row?.swap_count),
    swapsChange: num(row?.swap_count_change_pct),
    netDeposits: num(row?.net_deposits),
    volatility: num(row?.volatility),
    tokenX,
    tokenY,
    bins: bins?.bins ?? [],
    activeBinId: bins?.activeId ?? null,
  };
}

export async function loadMeteoraList(timeframe: string, poolType: string) {
  const filter = poolType === "dlmm" ? `&filter_by=${encodeURIComponent("pool_type=dlmm")}` : poolType === "damm" ? `&filter_by=${encodeURIComponent("pool_type=damm_v2")}` : "";
  const data = await pullJson(
    `https://pool-discovery-api.datapi.meteora.ag/pools?page_size=40&sort_by=${encodeURIComponent("volume:desc")}&timeframe=${timeframe}${filter}`,
  );
  return asArray(obj(data).data).map((item) => summarize(obj(item)));
}

function summarize(row: Record<string, unknown>) {
  const token = obj(row.token_x);
  return {
    address: str(row.pool_address),
    name: str(row.name),
    poolType: str(row.pool_type),
    feePct: num(row.fee_pct),
    binStep: num(obj(row.dlmm_params).bin_step),
    tvl: num(row.tvl),
    activeTvl: num(row.active_tvl),
    activeTvlChange: num(row.active_tvl_change_pct),
    fees: num(row.fee),
    feesChange: num(row.fee_change_pct),
    feesActiveTvl: num(row.fee_active_tvl_ratio),
    feesActiveTvlChange: num(row.fee_active_tvl_ratio_change_pct),
    volume: num(row.volume),
    volumeChange: num(row.volume_change_pct),
    volumeActiveTvl: num(row.volume_active_tvl_ratio),
    volumeActiveTvlChange: num(row.volume_active_tvl_ratio_change_pct),
    swaps: num(row.swap_count),
    swapsChange: num(row.swap_count_change_pct),
    traders: num(row.unique_traders),
    tradersChange: num(row.unique_traders_change_pct),
    totalLps: num(row.total_lps),
    netDeposits: num(row.net_deposits),
    holders: num(token.holders),
    avgVol: num(row.avg_volume),
    avgFee: num(row.avg_fee),
    volatility: num(row.volatility),
    top10: num(token.top_holders_pct),
    dev: num(token.dev_balance_pct),
    tokenAge: num(token.created_at),
    marketCap: num(token.market_cap),
    marketCapChange: num(row.base_token_market_cap_change_pct),
  };
}

async function loadBins(address: string, radius: number): Promise<{ activeId: number; bins: BinBar[] } | null> {
  try {
    const { createRequire } = await import("node:module");
    const require = createRequire(process.cwd() + "/package.json");
    const DLMM = require("@meteora-ag/dlmm");
    const { Connection, PublicKey } = require("@solana/web3.js");
    const create = DLMM.default?.create || DLMM.create;
    const connection = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
    const pool = await create(connection, new PublicKey(address));
    const activeId = Number(pool.lbPair.activeId);
    const result = await pool.getBinsAroundActiveBin(radius, radius);
    const rows = (result.bins || []) as Array<Record<string, unknown>>;
    const xDec = Number(pool.tokenX?.mint?.decimals ?? pool.lbPair?.tokenXMint ? 6 : 6);
    const yDec = Number(pool.tokenY?.mint?.decimals ?? 6);
    const bins = rows.map((bin) => ({
      binId: Number(bin.binId),
      price: Number(bin.price),
      x: Number(bin.xAmount) / 10 ** (Number.isFinite(xDec) ? xDec : 6),
      y: Number(bin.yAmount) / 10 ** (Number.isFinite(yDec) ? yDec : 6),
    }));
    return { activeId, bins: bins.filter((bin) => Number.isFinite(bin.price)) };
  } catch {
    return null;
  }
}

function tokenOf(row: Record<string, unknown>): MeteoraToken | null {
  if (!str(row.address) && !str(row.symbol)) return null;
  return {
    address: str(row.address),
    symbol: str(row.symbol),
    name: str(row.name),
    holders: num(row.holders),
    marketCap: num(row.market_cap),
    fdv: num(row.fdv),
    supply: num(row.total_supply),
    price: num(row.price),
    top10Pct: num(row.top_holders_pct),
    devPct: num(row.dev_balance_pct),
    freeze: typeof row.has_freeze_authority === "boolean" ? row.has_freeze_authority : null,
    mintAuth: typeof row.has_mint_authority === "boolean" ? row.has_mint_authority : null,
    createdAt: num(row.created_at),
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

void UA;
