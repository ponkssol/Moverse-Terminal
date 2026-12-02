import { CHAINS, chainById, chainFromDex, type ChainId } from "@/lib/chains";
import { enrichPools } from "@/lib/enrich";
import { feeFromConfig, probePoolFee } from "@/lib/fees";
import type {
  Authority,
  ChainStatus,
  DexGroup,
  FeeKind,
  Pool,
  ScanResult,
} from "@/lib/types";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const UA = "MoverseLP/1.0";
const TTL_MS = 75_000;
const FRESH_MIN_MS = 15_000;
const CHAIN_TTL_MS = 10 * 60_000;
const MAX_POOLS = 96;

type Draft = {
  chain: ChainId;
  address: string;
  dexName: string;
  dexGroup: DexGroup;
  labels: string[];
  base: { mint: string; symbol: string; name: string; logo: string | null };
  quote: { mint: string; symbol: string; name: string };
  createdAt: number | null;
  liquidityUsd: number | null;
  volume5m: number | null;
  volume1h: number | null;
  volume6h: number | null;
  volume24h: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  change5m: number | null;
  change1h: number | null;
  change24h: number | null;
  namedFee: number | null;
};

type FeeCache = { at: number; feePct: number | null; feeKind: FeeKind };
type AuthCache = { at: number; mint: Authority; freeze: Authority };

const feeCache = new Map<string, FeeCache>();
const authCache = new Map<string, AuthCache>();

let cache: { at: number; data: ScanResult } | null = null;
let inflight: Promise<ScanResult> | null = null;

export function getScan(opts?: { fresh?: boolean }): Promise<ScanResult> {
  const fresh = opts?.fresh ?? false;
  const age = cache ? Date.now() - cache.at : Infinity;
  if (cache && !fresh && age < TTL_MS) return Promise.resolve(cache.data);
  if (cache && fresh && age < FRESH_MIN_MS) return Promise.resolve(cache.data);
  if (inflight) return inflight;

  inflight = runScan()
    .then((data) => {
      cache = { at: Date.now(), data };
      return data;
    })
    .catch((error: unknown) => {
      if (cache) {
        const message = error instanceof Error ? error.message : "Latest scan failed";
        return {
          ...cache.data,
          warnings: [...cache.data.warnings, `${message}. Showing the previous scan.`],
        };
      }
      throw error;
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}

function draftKey(chain: ChainId, address: string) {
  return `${chain}:${address}`;
}

async function runScan(): Promise<ScanResult> {
  const started = Date.now();
  const warnings: string[] = [];
  const drafts = new Map<string, Draft>();
  const logos = new Map<string, string>();
  const geckoJobs = CHAINS.flatMap((chain) => [
    () => pull(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/new_pools?include=base_token,quote_token,dex&page=1`).then((result) => ({ chain, result })),
    () => pull(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/trending_pools?include=base_token,quote_token,dex&page=1`).then((result) => ({ chain, result })),
  ]);
  const geckoSettled: { chain: (typeof CHAINS)[number]; result: Pull }[] = [];
  for (let i = 0; i < geckoJobs.length; i += 4) {
    geckoSettled.push(...(await Promise.all(geckoJobs.slice(i, i + 4).map((job) => job()))));
  }
  const [profiles, boosts, tops] = await Promise.all([
    pull("https://api.dexscreener.com/token-profiles/latest/v1"),
    pull("https://api.dexscreener.com/token-boosts/latest/v1"),
    pull("https://api.dexscreener.com/token-boosts/top/v1"),
  ]);

  let geckoOk = false;
  for (const { chain, result } of geckoSettled) {
    if (!result.ok) {
      warnings.push(`${chain.name}: ${result.error}`);
      continue;
    }
    const added = ingestGecko(result.data, drafts, chain.id);
    if (added > 0) geckoOk = true;
  }

  const listed = new Map<ChainId, string[]>();
  let dexListOk = false;
  for (const result of [profiles, boosts, tops]) {
    if (!result.ok) {
      warnings.push(result.error);
      continue;
    }
    dexListOk = true;
    for (const entry of asArray(result.data)) {
      const row = obj(entry);
      const chain = chainFromDex(str(row.chainId));
      if (!chain) continue;
      const mint = str(row.tokenAddress);
      const icon = str(row.icon);
      if (mint && icon.startsWith("http")) logos.set(`${chain.id}:${mint}`, icon);
      if (!mint) continue;
      const bucket = listed.get(chain.id) ?? [];
      bucket.push(mint);
      listed.set(chain.id, bucket);
    }
  }

  let dexPairsOk = false;
  for (const chain of CHAINS) {
    const have = new Set(
      [...drafts.values()].filter((draft) => draft.chain === chain.id).map((draft) => draft.base.mint),
    );
    const ranked = [...drafts.values()]
      .filter((draft) => draft.chain === chain.id)
      .sort((a, b) => (b.volume1h ?? 0) - (a.volume1h ?? 0));
    const batch: string[] = [];
    for (const mint of [...ranked.slice(0, 8).map((draft) => draft.base.mint), ...(listed.get(chain.id) ?? [])]) {
      if (!mint || batch.includes(mint)) continue;
      batch.push(mint);
      if (batch.length >= 20) break;
    }
    if (batch.length === 0) continue;
    const result = await pull(`https://api.dexscreener.com/tokens/v1/${chain.dex}/${batch.join(",")}`);
    if (!result.ok) {
      warnings.push(result.error);
      continue;
    }
    const root = obj(result.data);
    const pairs = Array.isArray(result.data) ? result.data : asArray(root.pairs);
    if (pairs.length > 0) dexPairsOk = true;
    for (const pair of pairs) ingestDexPair(pair, drafts, have, logos, chain.id);
  }

  const chains: ChainStatus[] = CHAINS.map((chain) => {
    const pools = [...drafts.values()].filter((draft) => draft.chain === chain.id).length;
    return { id: chain.id, name: chain.name, pools, status: pools > 0 ? "ok" : "empty" };
  });
  for (const chain of chains) {
    if (chain.status === "empty") warnings.push(`${chain.name}: no data yet.`);
  }

  if (drafts.size === 0) {
    throw new Error("No pools came back from DexScreener or GeckoTerminal");
  }

  const { kept, truncated } = capDrafts([...drafts.values()]);
  if (truncated) {
    warnings.push(`Showing ${kept.length} of ${drafts.size} pools: the newest, plus the highest 1h volume.`);
  }

  const solanaKept = kept.filter((draft) => draft.chain === "solana");
  const rpc = await attachChain(solanaKept, warnings);

  const pools: Pool[] = kept.map((draft) => toPool(draft, logos));
  await enrichPools(pools);

  return {
    scannedAt: Date.now(),
    durationMs: Date.now() - started,
    warnings: unique(warnings),
    sources: { gecko: geckoOk, dexscreener: dexListOk || dexPairsOk, rpc },
    truncated,
    chains,
    pools,
  };
}

function toPool(draft: Draft, logos: Map<string, string>): Pool {
  const info = chainById(draft.chain);
  const fee = draft.chain === "solana" ? feeCache.get(draft.address) : undefined;
  const auth = draft.chain === "solana" ? authCache.get(draft.base.mint) : undefined;
  const named = draft.namedFee;
  const feePct = fee?.feePct ?? named;
  const feeKind: FeeKind =
    fee?.feeKind ??
    (draft.labels.includes("DLMM") || draft.dexName.toLowerCase().includes("dlmm") ? "dlmm" : named != null ? "fixed" : "unknown");
  const volLiq =
    draft.liquidityUsd != null && draft.liquidityUsd > 0 && draft.volume24h != null
      ? draft.volume24h / draft.liquidityUsd
      : null;
  const estFee24h = feePct != null && draft.volume24h != null ? (draft.volume24h * feePct) / 100 : null;
  const estFee1h = feePct != null && draft.volume1h != null ? (draft.volume1h * feePct) / 100 : null;
  const logo = draft.base.logo ?? logos.get(`${draft.chain}:${draft.base.mint}`) ?? null;
  const na = draft.chain !== "solana";
  return {
    chain: draft.chain,
    address: draft.address,
    dexName: draft.dexName,
    dexGroup: draft.dexGroup,
    labels: draft.labels,
    base: { ...draft.base, logo },
    quote: draft.quote,
    createdAt: draft.createdAt,
    liquidityUsd: draft.liquidityUsd,
    volume5m: draft.volume5m,
    volume1h: draft.volume1h,
    volume6h: draft.volume6h,
    volume24h: draft.volume24h,
    volLiq,
    feePct,
    feeKind,
    estFee1h,
    estFee24h,
    priceUsd: draft.priceUsd,
    marketCapUsd: draft.marketCapUsd,
    change5m: draft.change5m,
    change1h: draft.change1h,
    change24h: draft.change24h,
    mintAuth: na ? "na" : (auth?.mint ?? "unknown"),
    freezeAuth: na ? "na" : (auth?.freeze ?? "unknown"),
    rugScore: null,
    rugLevel: "na",
    rugRisks: [],
    holderCount: null,
    top10Pct: null,
    devPct: null,
    lpLockedPct: null,
    farmers: null,
    url: `https://dexscreener.com/${info?.dex ?? draft.chain}/${draft.address}`,
  };
}

function capDrafts(list: Draft[]): { kept: Draft[]; truncated: boolean } {
  const kept: Draft[] = [];
  for (const chain of CHAINS) {
    const rows = list.filter((draft) => draft.chain === chain.id);
    const newest = [...rows].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 6);
    const seen = new Set(newest.map((pool) => pool.address));
    const hottest = rows
      .filter((pool) => !seen.has(pool.address))
      .sort((a, b) => (b.volume1h ?? 0) - (a.volume1h ?? 0))
      .slice(0, 8);
    kept.push(...newest, ...hottest);
  }
  return { kept: kept.slice(0, MAX_POOLS), truncated: list.length > kept.length };
}

type Pull = { ok: true; data: Json } | { ok: false; error: string };

async function pull(url: string): Promise<Pull> {
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": UA },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, error: `${hostOf(url)} answered ${res.status}.` };
    return { ok: true, data: (await res.json()) as Json };
  } catch {
    return { ok: false, error: `${hostOf(url)} didn't answer.` };
  }
}

function hostOf(url: string): string {
  if (url.includes("geckoterminal")) return "GeckoTerminal";
  if (url.includes("dexscreener")) return "DexScreener";
  return "Upstream";
}

function ingestGecko(data: unknown, drafts: Map<string, Draft>, chain: ChainId): number {
  const root = obj(data);
  const included = new Map<string, unknown>();
  for (const item of asArray(root.included)) {
    const row = obj(item);
    const id = str(row.id);
    if (id) included.set(id, item);
  }
  let added = 0;
  for (const pool of asArray(root.data)) {
    const record = obj(pool);
    const attrs = obj(record.attributes);
    const rel = obj(record.relationships);
    const address = str(attrs.address);
    const key = draftKey(chain, address);
    if (!address || drafts.has(key)) continue;
    const baseRel = str(obj(obj(rel.base_token).data).id);
    const quoteRel = str(obj(obj(rel.quote_token).data).id);
    const dexRel = str(obj(obj(rel.dex).data).id);
    const base = tokenFromIncluded(included.get(baseRel));
    const quote = tokenFromIncluded(included.get(quoteRel));
    const dexName = str(obj(obj(included.get(dexRel)).attributes).name) || prettyDex(dexRel);
    const poolName = str(attrs.name);
    if (!base.mint) continue;
    drafts.set(key, {
      chain,
      address,
      dexName,
      dexGroup: dexGroup(dexName),
      labels: [],
      base,
      quote,
      createdAt: fromIso(attrs.pool_created_at),
      liquidityUsd: num(attrs.reserve_in_usd),
      volume5m: num(obj(attrs.volume_usd).m5),
      volume1h: num(obj(attrs.volume_usd).h1),
      volume6h: num(obj(attrs.volume_usd).h6),
      volume24h: num(obj(attrs.volume_usd).h24),
      priceUsd: num(attrs.base_token_price_usd),
      marketCapUsd: num(attrs.market_cap_usd),
      change5m: num(obj(attrs.price_change_percentage).m5),
      change1h: num(obj(attrs.price_change_percentage).h1),
      change24h: num(obj(attrs.price_change_percentage).h24),
      namedFee: feeFromName(poolName),
    });
    added += 1;
  }
  return added;
}

function ingestDexPair(
  pair: unknown,
  drafts: Map<string, Draft>,
  geckoMints: Set<string>,
  logos: Map<string, string>,
  chain: ChainId,
) {
  const row = obj(pair);
  const pairChain = chainFromDex(str(row.chainId));
  if (pairChain && pairChain.id !== chain) return;
  const address = str(row.pairAddress);
  const baseToken = obj(row.baseToken);
  const quoteToken = obj(row.quoteToken);
  const mint = str(baseToken.address);
  const key = draftKey(chain, address);
  if (!address || !mint) return;
  const info = obj(row.info);
  const image = str(info.imageUrl);
  if (image.startsWith("http")) logos.set(`${chain}:${mint}`, image);
  const labels = asArray(row.labels).map((label) => str(label)).filter(Boolean);
  const dexId = str(row.dexId);
  const existing = drafts.get(key);
  const market = {
    createdAt: fromMs(row.pairCreatedAt),
    liquidityUsd: num(obj(row.liquidity).usd),
    volume5m: num(obj(row.volume).m5),
    volume1h: num(obj(row.volume).h1),
    volume6h: num(obj(row.volume).h6),
    volume24h: num(obj(row.volume).h24),
    priceUsd: num(row.priceUsd),
    marketCapUsd: num(row.marketCap),
    change5m: num(obj(row.priceChange).m5),
    change1h: num(obj(row.priceChange).h1),
    change24h: num(obj(row.priceChange).h24),
    namedFee: null as number | null,
  };

  if (existing) {
    existing.labels = labels.length > 0 ? labels : existing.labels;
    existing.dexName = prettyDex(dexId) || existing.dexName;
    existing.dexGroup = dexGroup(existing.dexName);
    if (!existing.base.logo && image.startsWith("http")) existing.base.logo = image;
    if (existing.base.symbol.length <= 1 && str(baseToken.symbol)) {
      existing.base.symbol = str(baseToken.symbol);
    }
    if (market.liquidityUsd != null) existing.liquidityUsd = market.liquidityUsd;
    if (market.volume5m != null) existing.volume5m = market.volume5m;
    if (market.volume1h != null) existing.volume1h = market.volume1h;
    if (market.volume6h != null) existing.volume6h = market.volume6h;
    if (market.volume24h != null) existing.volume24h = market.volume24h;
    if (market.priceUsd != null) existing.priceUsd = market.priceUsd;
    if (market.marketCapUsd != null) existing.marketCapUsd = market.marketCapUsd;
    if (market.change5m != null) existing.change5m = market.change5m;
    if (market.change1h != null) existing.change1h = market.change1h;
    if (market.change24h != null) existing.change24h = market.change24h;
    if (existing.createdAt == null) existing.createdAt = market.createdAt;
    return;
  }

  if (geckoMints.has(mint)) {
    const sibling = [...drafts.values()].find((draft) => draft.chain === chain && draft.base.mint === mint);
    if (sibling && !sibling.base.logo && image.startsWith("http")) sibling.base.logo = image;
    if (sibling && sibling.labels.length === 0 && labels.length > 0 && sibling.address === address) {
      sibling.labels = labels;
    }
    return;
  }

  drafts.set(key, {
    chain,
    address,
    dexName: prettyDex(dexId),
    dexGroup: dexGroup(dexId),
    labels,
    base: {
      mint,
      symbol: str(baseToken.symbol) || mint.slice(0, 4),
      name: str(baseToken.name) || str(baseToken.symbol) || "Unknown",
      logo: image.startsWith("http") ? image : null,
    },
    quote: {
      mint: str(quoteToken.address),
      symbol: str(quoteToken.symbol) || "—",
      name: str(quoteToken.name),
    },
    ...market,
  });
  geckoMints.add(mint);
}

async function attachChain(drafts: Draft[], warnings: string[]): Promise<boolean> {
  const now = Date.now();
  const needFees = drafts.filter((draft) => {
    const hit = feeCache.get(draft.address);
    return !hit || now - hit.at > CHAIN_TTL_MS;
  });
  const needAuth = unique(
    drafts
      .map((draft) => draft.base.mint)
      .filter((mint) => {
        const hit = authCache.get(mint);
        return !hit || now - hit.at > CHAIN_TTL_MS;
      }),
  );

  let ok = needFees.length === 0 && needAuth.length === 0 && (feeCache.size > 0 || authCache.size > 0);

  try {
    if (needFees.length > 0) {
      const accounts = await multipleAccounts(
        needFees.map((draft) => draft.address),
        "base64",
      );
      const configs: { program: "cpmm" | "clmm"; config: string; pools: string[] }[] = [];
      const waiting = new Map<string, string[]>();

      needFees.forEach((draft, index) => {
        const account = obj(accounts[index]);
        if (!accounts[index]) {
          rememberFee(draft, { feePct: null, feeKind: draft.labels.includes("DLMM") ? "dlmm" : "unknown" });
          return;
        }
        const encoded = asArray(account.data)[0];
        const data = decodeBase64(str(encoded));
        const owner = str(account.owner);
        const probe = data ? probePoolFee(owner, data) : { status: "unknown" as const };
        if (probe.status === "resolved") {
          rememberFee(draft, probe.fee);
          ok = true;
          return;
        }
        if (probe.status === "config") {
          const pools = waiting.get(probe.config) ?? [];
          pools.push(draft.address);
          waiting.set(probe.config, pools);
          if (!configs.some((item) => item.config === probe.config)) {
            configs.push({ program: probe.program, config: probe.config, pools });
          }
          return;
        }
        rememberFee(draft, {
          feePct: null,
          feeKind: draft.labels.includes("DLMM") ? "dlmm" : "unknown",
        });
      });

      if (configs.length > 0) {
        const configAccounts = await multipleAccounts(
          configs.map((item) => item.config),
          "base64",
        );
        configs.forEach((item, index) => {
          const account = configAccounts[index] ? obj(configAccounts[index]) : null;
          const data = account ? decodeBase64(str(asArray(account.data)[0])) : null;
          const pct = data ? feeFromConfig(item.program, data) : null;
          for (const address of waiting.get(item.config) ?? []) {
            const draft = drafts.find((pool) => pool.address === address);
            if (!draft) continue;
            if (pct == null) {
              rememberFee(draft, {
                feePct: null,
                feeKind: draft.labels.includes("DLMM") ? "dlmm" : "unknown",
              });
            } else {
              rememberFee(draft, { feePct: pct, feeKind: "fixed" });
              ok = true;
            }
          }
        });
      }
    }

    if (needAuth.length > 0) {
      const accounts = await multipleAccounts(needAuth, "jsonParsed");
      needAuth.forEach((mint, index) => {
        const parsed = readAuthority(accounts[index]);
        authCache.set(mint, { at: Date.now(), ...parsed });
        if (parsed.mint !== "unknown" || parsed.freeze !== "unknown") ok = true;
      });
    }
  } catch {
    warnings.push("Solana RPC didn't answer. Fee tier and mint authority may show unknown.");
    for (const draft of needFees) {
      if (!feeCache.has(draft.address)) {
        rememberFee(draft, {
          feePct: null,
          feeKind: draft.labels.includes("DLMM") ? "dlmm" : "unknown",
        });
      }
    }
    return feeCache.size > 0 || authCache.size > 0;
  }

  return ok;
}

function rememberFee(draft: Draft, fee: { feePct: number | null; feeKind: FeeKind }) {
  feeCache.set(draft.address, { at: Date.now(), ...fee });
}

async function multipleAccounts(addresses: string[], encoding: "base64" | "jsonParsed"): Promise<Json[]> {
  const out: Json[] = [];
  for (let i = 0; i < addresses.length; i += 75) {
    const chunk = addresses.slice(i, i + 75);
    const result = await rpc("getMultipleAccounts", [chunk, { encoding }]);
    const value = asArray(obj(result).value);
    for (let n = 0; n < chunk.length; n += 1) out.push(value[n] ?? null);
  }
  return out;
}

async function rpc(method: string, params: unknown): Promise<Json> {
  let last = "Solana RPC failed";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.status === 429) {
      last = "Solana RPC rate limited";
      await sleep(500 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Solana RPC answered ${res.status}`);
    const json = (await res.json()) as { result?: Json; error?: { message?: string } };
    if (json.error) throw new Error(json.error.message || "Solana RPC error");
    return json.result ?? null;
  }
  throw new Error(last);
}

function readAuthority(account: unknown): { mint: Authority; freeze: Authority } {
  const parsed = obj(obj(obj(account).data).parsed);
  if (str(parsed.type) !== "mint") return { mint: "unknown", freeze: "unknown" };
  const info = obj(parsed.info);
  return {
    mint: authorityField(info, "mintAuthority"),
    freeze: authorityField(info, "freezeAuthority"),
  };
}

function authorityField(info: Record<string, unknown>, key: string): Authority {
  if (!(key in info)) return "unknown";
  const value = info[key];
  if (value === null) return "revoked";
  if (typeof value === "string" && value.length > 0) return "active";
  return "unknown";
}

function decodeBase64(value: string): Uint8Array | null {
  if (!value) return null;
  try {
    return new Uint8Array(Buffer.from(value, "base64"));
  } catch {
    return null;
  }
}

function tokenFromIncluded(item: unknown): Draft["base"] {
  const attrs = obj(obj(item).attributes);
  const mint = str(attrs.address);
  const symbol = str(attrs.symbol);
  const image = str(attrs.image_url);
  return {
    mint,
    symbol: symbol || (mint ? mint.slice(0, 4) : "—"),
    name: str(attrs.name) || symbol || "Unknown",
    logo: image.startsWith("http") ? image : null,
  };
}

function dexGroup(name: string): DexGroup {
  const value = name.toLowerCase();
  if (value.includes("pumpswap") || (value.includes("pump") && value.includes("swap"))) return "pumpswap";
  if (value.includes("pump")) return "pumpfun";
  if (value.includes("raydium")) return "raydium";
  if (value.includes("meteora")) return "meteora";
  if (value.includes("orca")) return "orca";
  if (value.includes("pancake")) return "pancake";
  if (value.includes("aerodrome")) return "aerodrome";
  if (value.includes("uniswap")) return "uniswap";
  return "other";
}

function feeFromName(name: string): number | null {
  const match = name.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0 || value > 10) return null;
  return value;
}

function prettyDex(id: string): string {
  const group = dexGroup(id);
  if (group === "raydium") return "Raydium";
  if (group === "meteora") return "Meteora";
  if (group === "orca") return "Orca";
  if (group === "pumpswap") return "PumpSwap";
  if (group === "pumpfun") return "Pump.fun";
  if (!id) return "Unknown";
  return id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

type Json = unknown;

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

function fromIso(value: Json | undefined): number | null {
  const text = str(value);
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? stamp(ms) : null;
}

function fromMs(value: Json | undefined): number | null {
  const raw = num(value);
  if (raw == null || raw <= 0) return null;
  return stamp(raw < 1e12 ? raw * 1000 : raw);
}

function stamp(ms: number): number | null {
  if (ms < Date.parse("2020-01-01") || ms > Date.now() + 86_400_000) return null;
  return ms;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
