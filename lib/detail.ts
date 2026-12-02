import { chainById, type ChainId } from "@/lib/chains";
import { dlmmFarmers, pullJson, rugLevelFrom } from "@/lib/enrich";
import { loadMeteoraPool, type MeteoraPool } from "@/lib/meteora";
import { getScan } from "@/lib/scan";
import type { Pool, RugRisk } from "@/lib/types";

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
export type Trade = {
  time: string;
  side: string;
  usd: number | null;
  price: number | null;
  size: number | null;
  wallet: string;
  tx: string;
};

export type HolderRow = { address: string; pct: number | null };

export type PoolDetail = {
  pool: Pool;
  candles: Candle[];
  trades: Trade[];
  feeVariablePct: number | null;
  binStep: number | null;
  holderCount: number | null;
  top10Pct: number | null;
  topHolders: HolderRow[];
  devPct: number | null;
  lpLockedPct: number | null;
  farmers: number | null;
  risks: RugRisk[];
  links: { label: string; href: string }[];
  scannedAt: number;
  meteora: MeteoraPool | null;
  jupiter: { inAmount: string; outAmount: string; price: number | null } | null;
};

const TF: Record<string, { frame: string; aggregate: number }> = {
  "1m": { frame: "minute", aggregate: 1 },
  "5m": { frame: "minute", aggregate: 5 },
  "15m": { frame: "minute", aggregate: 15 },
  "1h": { frame: "hour", aggregate: 1 },
  "4h": { frame: "hour", aggregate: 4 },
  "1d": { frame: "day", aggregate: 1 },
};

export async function loadPoolDetail(chainId: string, address: string, tf: string): Promise<PoolDetail | null> {
  const chain = chainById(chainId);
  if (!chain) return null;
  const scan = await getScan().catch(() => null);
  let pool = scan?.pools.find((row) => row.chain === chain.id && row.address === address) ?? null;
  if (!pool) pool = await poolFromGecko(chain.id, address);
  const meteora = chain.kind === "solana" ? await loadMeteoraPool(address) : null;
  if (!pool && meteora) pool = poolFromMeteora(chain.id, address, meteora);
  if (!pool) return null;
  if (meteora?.poolType === "dlmm") {
    pool = { ...pool, feePct: pool.feePct ?? meteora.baseFeePct, feeKind: "dlmm", dexGroup: "meteora", dexName: pool.dexName || "Meteora DLMM" };
  }

  const spec = TF[tf] ?? TF["1h"];
  const [ohlcv, tradesRaw, extra] = await Promise.all([
    pullOhlcv(
      `https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${address}/ohlcv/${spec.frame}?aggregate=${spec.aggregate}&limit=120&currency=usd`,
    ),
    pullJson(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${address}/trades`),
    chain.kind === "solana" ? solanaSafety(pool) : Promise.resolve(null),
  ]);

  let candles = readGeckoCandles(ohlcv);
  if (candles.length < 2 && meteora) {
    const fallback = await meteoraCandles(address, tf, meteora.tokenY?.price ?? null);
    if (fallback.length > candles.length) candles = fallback;
  }

  const feeVariablePct = meteora?.dynamicFeePct ?? null;
  const binStep = meteora?.binStep ?? null;
  const farmers = pool.farmers ?? (pool.feeKind === "dlmm" ? await dlmmFarmers(address) : null);
  const jupiter = meteora?.tokenX && meteora.tokenY
    ? await jupiterPrice(meteora.tokenX.address, meteora.tokenY.address)
    : null;

  return {
    pool: {
      ...pool,
      holderCount: extra?.holderCount ?? pool.holderCount,
      top10Pct: extra?.top10Pct ?? pool.top10Pct,
      devPct: extra?.devPct ?? pool.devPct,
      lpLockedPct: extra?.lpLockedPct ?? pool.lpLockedPct,
      rugScore: extra?.rugScore ?? pool.rugScore,
      rugLevel: extra?.rugLevel ?? pool.rugLevel,
      rugRisks: extra?.risks ?? pool.rugRisks,
      farmers,
    },
    candles,
    trades: readTrades(tradesRaw, pool.base.mint),
    feeVariablePct,
    binStep,
    holderCount: extra?.holderCount ?? pool.holderCount,
    top10Pct: extra?.top10Pct ?? pool.top10Pct,
    topHolders: extra?.topHolders ?? [],
    devPct: extra?.devPct ?? pool.devPct,
    lpLockedPct: extra?.lpLockedPct ?? pool.lpLockedPct,
    farmers,
    risks: extra?.risks ?? pool.rugRisks,
    links: linksFor(pool, meteora),
    scannedAt: Date.now(),
    meteora,
    jupiter,
  };
}

async function jupiterPrice(input: string, output: string) {
  const amount = "1000000";
  const data = await pullJson(
    `https://lite-api.jup.ag/swap/v1/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=50`,
  );
  if (!data) return null;
  const inn = num(data.inAmount);
  const out = num(data.outAmount);
  return {
    inAmount: str(data.inAmount) || amount,
    outAmount: str(data.outAmount),
    price: inn && out ? out / inn : null,
  };
}

export async function loadTrades(chainId: string, address: string): Promise<Trade[]> {
  const chain = chainById(chainId);
  if (!chain) return [];
  const scan = await getScan().catch(() => null);
  const base = scan?.pools.find((row) => row.chain === chain.id && row.address === address)?.base.mint ?? "";
  const tradesRaw = await pullJson(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${address}/trades`);
  return readTrades(tradesRaw, base);
}

async function poolFromGecko(chain: ChainId, address: string): Promise<Pool | null> {
  const info = chainById(chain);
  if (!info) return null;
  const data = await pullJson(
    `https://api.geckoterminal.com/api/v2/networks/${info.gecko}/pools/${address}?include=base_token,quote_token,dex`,
  );
  const record = obj(obj(data).data);
  const attrs = obj(record.attributes);
  if (!str(attrs.address)) return null;
  const included = new Map<string, Record<string, unknown>>();
  for (const item of asArray(obj(data).included)) {
    const row = obj(item);
    if (str(row.id)) included.set(str(row.id), row);
  }
  const rel = obj(record.relationships);
  const base = token(included.get(str(obj(obj(rel.base_token).data).id)));
  const quote = token(included.get(str(obj(obj(rel.quote_token).data).id)));
  const dexName = str(obj(included.get(str(obj(obj(rel.dex).data).id))?.attributes).name) || "Unknown";
  const fee = feeFromName(str(attrs.name));
  const liq = num(attrs.reserve_in_usd);
  const vol24 = num(obj(attrs.volume_usd).h24);
  const vol1 = num(obj(attrs.volume_usd).h1);
  return {
    chain,
    address,
    dexName,
    dexGroup: "other",
    labels: [],
    base,
    quote: { mint: quote.mint, symbol: quote.symbol, name: quote.name },
    createdAt: Date.parse(str(attrs.pool_created_at)) || null,
    liquidityUsd: liq,
    volume5m: num(obj(attrs.volume_usd).m5),
    volume1h: vol1,
    volume6h: num(obj(attrs.volume_usd).h6),
    volume24h: vol24,
    volLiq: liq && vol24 ? vol24 / liq : null,
    feePct: fee,
    feeKind: dexName.toLowerCase().includes("dlmm") ? "dlmm" : fee != null ? "fixed" : "unknown",
    estFee1h: fee != null && vol1 != null ? (vol1 * fee) / 100 : null,
    estFee24h: fee != null && vol24 != null ? (vol24 * fee) / 100 : null,
    priceUsd: num(attrs.base_token_price_usd),
    marketCapUsd: num(attrs.market_cap_usd),
    change5m: num(obj(attrs.price_change_percentage).m5),
    change1h: num(obj(attrs.price_change_percentage).h1),
    change24h: num(obj(attrs.price_change_percentage).h24),
    mintAuth: chain === "solana" ? "unknown" : "na",
    freezeAuth: chain === "solana" ? "unknown" : "na",
    rugScore: null,
    rugLevel: "na",
    rugRisks: [],
    holderCount: null,
    top10Pct: null,
    devPct: null,
    lpLockedPct: null,
    farmers: null,
    url: `https://dexscreener.com/${info.dex}/${address}`,
  };
}

async function solanaSafety(pool: Pool) {
  const report = await pullJson(`https://api.rugcheck.xyz/v1/tokens/${pool.base.mint}/report`);
  if (!report) return null;
  const risks = asArray(report.risks).map((row) => ({
    name: str(obj(row).name),
    level: str(obj(row).level) || "info",
    description: str(obj(row).description),
  }));
  const score = num(report.score_normalised);
  const holders = asArray(report.topHolders);
  const topHolders = holders.slice(0, 10).map((row) => ({
    address: str(obj(row).address) || str(obj(row).owner),
    pct: num(obj(row).pct),
  }));
  const top10 = topHolders.reduce((sum, row) => sum + (row.pct ?? 0), 0);
  const supply = num(obj(report.token).supply);
  const creator = num(report.creatorBalance);
  const dev = supply && creator != null && supply > 0 ? (creator / supply) * 100 : null;
  const market = asArray(report.markets).map(obj).find((row) => str(row.pubkey) === pool.address);
  const locked = num(obj(market?.lp).lpLockedPct) ?? num(report.lpLockedPct);
  return {
    holderCount: int(report.totalHolders),
    top10Pct: topHolders.length ? Math.round(top10 * 10) / 10 : null,
    topHolders,
    devPct: dev != null && dev <= 100 ? Math.round(dev * 10) / 10 : null,
    lpLockedPct: locked,
    rugScore: score,
    rugLevel: rugLevelFrom(risks, score),
    risks: risks.slice(0, 6),
  };
}

function linksFor(pool: Pool, meteora: MeteoraPool | null): { label: string; href: string }[] {
  const links = [{ label: "DexScreener", href: pool.url }];
  if (pool.chain === "solana") links.push({ label: "Solscan", href: `https://solscan.io/account/${pool.address}` });
  if (pool.chain === "ethereum") links.push({ label: "Etherscan", href: `https://etherscan.io/address/${pool.address}` });
  if (pool.chain === "bsc") links.push({ label: "BscScan", href: `https://bscscan.com/address/${pool.address}` });
  if (pool.chain === "base") links.push({ label: "BaseScan", href: `https://basescan.org/address/${pool.address}` });
  if (pool.dexGroup === "meteora" || pool.feeKind === "dlmm") {
    links.push({ label: "Meteora", href: `https://app.meteora.ag/dlmm/${pool.address}` });
  }
  if (pool.dexGroup === "raydium") {
    links.push({ label: "Raydium", href: `https://raydium.io/liquidity-pools/?token=${pool.base.mint}` });
  }
  const mint = meteora?.tokenX?.address || pool.base.mint;
  const tools: { label: string; href: string }[] = [
    { label: "Jupiter", href: `https://jup.ag/swap?sell=${pool.quote.mint}&buy=${mint}` },
    { label: "Birdeye", href: `https://birdeye.so/token/${mint}?chain=${pool.chain === "solana" ? "solana" : pool.chain}` },
    { label: "GeckoTerminal", href: `https://www.geckoterminal.com/${pool.chain === "ethereum" ? "eth" : pool.chain}/pools/${pool.address}` },
    { label: "DEXTools", href: `https://www.dextools.io/app/en/${pool.chain}/pair-explorer/${pool.address}` },
    { label: "GMGN", href: `https://gmgn.ai/${pool.chain === "solana" ? "sol" : pool.chain}/token/${mint}` },
  ];
  if (pool.chain === "solana") {
    tools.push(
      { label: "Banana Gun", href: "https://t.me/BananaGunSolana_bot" },
      { label: "Fluxbot", href: "https://t.me/fluxbeam_bot" },
      { label: "Trojan", href: "https://t.me/solaboratory_bot" },
      { label: "Maestro", href: "https://t.me/MaestroSniperBot" },
    );
  }
  return [...links, ...tools];
}

const METEORA_FRAME: Record<string, { frame: string; step: number }> = {
  "1m": { frame: "5m", step: 300 },
  "5m": { frame: "5m", step: 300 },
  "15m": { frame: "30m", step: 1800 },
  "1h": { frame: "1h", step: 3600 },
  "4h": { frame: "4h", step: 14400 },
  "1d": { frame: "24h", step: 86400 },
};

async function pullOhlcv(url: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "MoverseLP/1.0" },
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      if (res.status === 429 && attempt === 0) {
        const retry = Number(res.headers.get("retry-after"));
        const wait = Number.isFinite(retry) && retry > 0 ? Math.min(retry, 2) : 0.8;
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        continue;
      }
      if (!res.ok) return null;
      const body = obj(await res.json());
      return body;
    } catch {
      return null;
    }
  }
  return null;
}

function readGeckoCandles(ohlcv: Record<string, unknown> | null): Candle[] {
  return asArray(obj(obj(obj(ohlcv).data).attributes).ohlcv_list)
    .map(readCandle)
    .filter((row): row is Candle => row != null)
    .reverse();
}

async function meteoraCandles(address: string, tf: string, quoteUsd: number | null): Promise<Candle[]> {
  const spec = METEORA_FRAME[tf] ?? METEORA_FRAME["1h"];
  const now = Math.floor(Date.now() / 1000);
  const span = spec.step * 10;
  const raws = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      pullJson(
        `https://dlmm.datapi.meteora.ag/pools/${address}/ohlcv?timeframe=${spec.frame}&start_time=${now - span * (index + 1)}`,
      ),
    ),
  );
  const scale = quoteUsd != null && quoteUsd > 0 ? quoteUsd : 1;
  const byTime = new Map<number, Candle>();
  for (const raw of raws) {
    for (const item of asArray(obj(raw).data)) {
      const row = obj(item);
      const t = num(row.timestamp);
      const open = num(row.open);
      const high = num(row.high);
      const low = num(row.low);
      const close = num(row.close);
      if (t == null || open == null || high == null || low == null || close == null) continue;
      byTime.set(t, {
        t,
        o: open * scale,
        h: high * scale,
        l: low * scale,
        c: close * scale,
        v: num(row.volume) ?? 0,
      });
    }
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

function readCandle(value: unknown): Candle | null {
  if (!Array.isArray(value) || value.length < 6) return null;
  const [t, o, h, l, c, v] = value.map((item) => Number(item));
  if (![t, o, h, l, c].every((n) => Number.isFinite(n))) return null;
  return { t, o, h, l, c, v: Number.isFinite(v) ? v : 0 };
}

function readTrades(raw: Record<string, unknown> | null, baseMint: string): Trade[] {
  return asArray(obj(raw).data)
    .slice(0, 40)
    .map((row) => readTrade(row, baseMint))
    .filter((row): row is Trade => row != null);
}

function readTrade(value: unknown, baseMint: string): Trade | null {
  const attrs = obj(obj(value).attributes);
  const time = str(attrs.block_timestamp);
  if (!time) return null;
  const fromMint = str(attrs.from_token_address);
  const toMint = str(attrs.to_token_address);
  const base = baseMint.toLowerCase();
  const fromIsBase = Boolean(base) && fromMint.toLowerCase() === base;
  const toIsBase = Boolean(base) && toMint.toLowerCase() === base;
  let size: number | null = null;
  if (fromIsBase) size = num(attrs.from_token_amount);
  else if (toIsBase) size = num(attrs.to_token_amount);
  else size = num(attrs.to_token_amount) ?? num(attrs.from_token_amount);
  const price = fromIsBase
    ? num(attrs.price_from_in_usd)
    : toIsBase
      ? num(attrs.price_to_in_usd)
      : num(attrs.price_from_in_usd) ?? num(attrs.price_to_in_usd);
  return {
    time,
    side: str(attrs.kind) || "swap",
    usd: num(attrs.volume_in_usd),
    price,
    size,
    wallet: str(attrs.tx_from_address),
    tx: str(attrs.tx_hash),
  };
}

function poolFromMeteora(chain: ChainId, address: string, meta: MeteoraPool): Pool {
  const base = meta.tokenX;
  const quote = meta.tokenY;
  return {
    chain,
    address,
    dexName: "Meteora DLMM",
    dexGroup: "meteora",
    labels: ["dlmm"],
    base: { mint: base?.address ?? "", symbol: base?.symbol || "—", name: base?.name || "", logo: null },
    quote: { mint: quote?.address ?? "", symbol: quote?.symbol || "—", name: quote?.name || "" },
    createdAt: null,
    liquidityUsd: meta.tvl,
    volume5m: null,
    volume1h: null,
    volume6h: null,
    volume24h: meta.volume24h,
    volLiq: meta.tvl && meta.volume24h ? meta.volume24h / meta.tvl : null,
    feePct: meta.baseFeePct,
    feeKind: "dlmm",
    estFee1h: null,
    estFee24h: meta.fees24h,
    priceUsd: base?.price ?? meta.price,
    marketCapUsd: base?.marketCap ?? null,
    change5m: null,
    change1h: null,
    change24h: meta.priceChangePct,
    mintAuth: base?.mintAuth == null ? "unknown" : base.mintAuth ? "active" : "revoked",
    freezeAuth: base?.freeze == null ? "unknown" : base.freeze ? "active" : "revoked",
    rugScore: null,
    rugLevel: "na",
    rugRisks: [],
    holderCount: base?.holders ?? null,
    top10Pct: base?.top10Pct ?? null,
    devPct: base?.devPct ?? null,
    lpLockedPct: null,
    farmers: meta.totalLps,
    url: `https://app.meteora.ag/dlmm/${address}`,
  };
}

function token(row: Record<string, unknown> | undefined): Pool["base"] {
  const attrs = obj(row?.attributes);
  const mint = str(attrs.address);
  const symbol = str(attrs.symbol) || mint.slice(0, 4) || "—";
  return {
    mint,
    symbol,
    name: str(attrs.name) || symbol,
    logo: str(attrs.image_url).startsWith("http") ? str(attrs.image_url) : null,
  };
}

function feeFromName(name: string): number | null {
  const match = name.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 && value <= 10 ? value : null;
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
  return parsed == null ? null : Math.round(parsed);
}
