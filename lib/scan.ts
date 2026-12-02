import { feeFromConfig, probePoolFee } from "@/lib/fees";
import type {
  Authority,
  DexGroup,
  FeeKind,
  Pool,
  ScanResult,
} from "@/lib/types";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const UA = "RakeLPMonitor/1.0";
const TTL_MS = 45_000;
const FRESH_MIN_MS = 15_000;
const CHAIN_TTL_MS = 10 * 60_000;
const MAX_POOLS = 80;

type Draft = {
  address: string;
  dexName: string;
  dexGroup: DexGroup;
  labels: string[];
  base: { mint: string; symbol: string; name: string; logo: string | null };
  quote: { mint: string; symbol: string; name: string };
  createdAt: number | null;
  liquidityUsd: number | null;
  volume1h: number | null;
  volume24h: number | null;
  priceUsd: number | null;
  change1h: number | null;
  change24h: number | null;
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

async function runScan(): Promise<ScanResult> {
  const started = Date.now();
  const warnings: string[] = [];
  const drafts = new Map<string, Draft>();
  const logos = new Map<string, string>();

  const [geckoNew, geckoTrend, geckoTrend2, profiles, boosts, tops] = await Promise.all([
    pull("https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token,quote_token,dex&page=1"),
    pull("https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1"),
    pull("https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token,quote_token,dex&page=2"),
    pull("https://api.dexscreener.com/token-profiles/latest/v1"),
    pull("https://api.dexscreener.com/token-boosts/latest/v1"),
    pull("https://api.dexscreener.com/token-boosts/top/v1"),
  ]);

  let geckoOk = false;
  for (const result of [geckoNew, geckoTrend, geckoTrend2]) {
    if (!result.ok) {
      warnings.push(result.error);
      continue;
    }
    const added = ingestGecko(result.data, drafts);
    if (added > 0) geckoOk = true;
  }
  if (!geckoOk) warnings.push("GeckoTerminal returned no Solana pools.");

  const listedMints: string[] = [];
  let dexListOk = false;
  for (const result of [profiles, boosts, tops]) {
    if (!result.ok) {
      warnings.push(result.error);
      continue;
    }
    dexListOk = true;
    for (const entry of asArray(result.data)) {
      const row = obj(entry);
      if (str(row.chainId) !== "solana") continue;
      const mint = str(row.tokenAddress);
      const icon = str(row.icon);
      if (mint && icon.startsWith("http")) logos.set(mint, icon);
      if (mint) listedMints.push(mint);
    }
  }

  const knownMints = new Set<string>();
  for (const draft of drafts.values()) knownMints.add(draft.base.mint);

  const byVolume = [...drafts.values()].sort((a, b) => (b.volume1h ?? 0) - (a.volume1h ?? 0));
  const byAge = [...drafts.values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const enrichMints: string[] = [];
  const seenMints = new Set<string>();
  for (const mint of [
    ...byAge.slice(0, 20).map((draft) => draft.base.mint),
    ...byVolume.map((draft) => draft.base.mint),
    ...listedMints,
  ]) {
    if (!mint || seenMints.has(mint)) continue;
    seenMints.add(mint);
    enrichMints.push(mint);
    if (enrichMints.length >= 60) break;
  }

  let dexPairsOk = false;
  for (let i = 0; i < enrichMints.length; i += 30) {
    const batch = enrichMints.slice(i, i + 30);
    const url = `https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`;
    const result = await pull(url);
    if (!result.ok) {
      warnings.push(result.error);
      continue;
    }
    const root = obj(result.data);
    const pairs = Array.isArray(result.data) ? result.data : asArray(root.pairs);
    if (pairs.length > 0) dexPairsOk = true;
    for (const pair of pairs) ingestDexPair(pair, drafts, knownMints, logos);
  }

  const dexscreener = dexListOk || dexPairsOk;
  if (!dexscreener) warnings.push("DexScreener returned no Solana pairs.");

  if (drafts.size === 0) {
    throw new Error("No pools came back from DexScreener or GeckoTerminal");
  }

  const { kept, truncated } = capDrafts([...drafts.values()]);
  if (truncated) {
    warnings.push(`Showing ${kept.length} of ${drafts.size} pools: the newest, plus the highest 1h volume.`);
  }

  const rpc = await attachChain(kept, warnings);

  const pools: Pool[] = kept.map((draft) => {
    const fee = feeCache.get(draft.address);
    const auth = authCache.get(draft.base.mint);
    const feePct = fee?.feePct ?? null;
    const feeKind: FeeKind = fee?.feeKind ?? (draft.labels.includes("DLMM") ? "dlmm" : "unknown");
    const volLiq =
      draft.liquidityUsd != null && draft.liquidityUsd > 0 && draft.volume24h != null
        ? draft.volume24h / draft.liquidityUsd
        : null;
    const estFee24h =
      feePct != null && draft.volume24h != null ? (draft.volume24h * feePct) / 100 : null;
    const logo = draft.base.logo ?? logos.get(draft.base.mint) ?? null;
    return {
      address: draft.address,
      dexName: draft.dexName,
      dexGroup: draft.dexGroup,
      labels: draft.labels,
      base: { ...draft.base, logo },
      quote: draft.quote,
      createdAt: draft.createdAt,
      liquidityUsd: draft.liquidityUsd,
      volume1h: draft.volume1h,
      volume24h: draft.volume24h,
      volLiq,
      feePct,
      feeKind,
      estFee24h,
      priceUsd: draft.priceUsd,
      change1h: draft.change1h,
      change24h: draft.change24h,
      mintAuth: auth?.mint ?? "unknown",
      freezeAuth: auth?.freeze ?? "unknown",
      url: `https://dexscreener.com/solana/${draft.address}`,
    };
  });

  return {
    scannedAt: Date.now(),
    durationMs: Date.now() - started,
    warnings: unique(warnings),
    sources: { gecko: geckoOk, dexscreener, rpc },
    truncated,
    pools,
  };
}

function capDrafts(list: Draft[]): { kept: Draft[]; truncated: boolean } {
  if (list.length <= MAX_POOLS) return { kept: list, truncated: false };
  const newest = [...list].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 20);
  const seen = new Set(newest.map((pool) => pool.address));
  const hottest = [...list]
    .filter((pool) => !seen.has(pool.address))
    .sort((a, b) => (b.volume1h ?? 0) - (a.volume1h ?? 0))
    .slice(0, MAX_POOLS - newest.length);
  return { kept: [...newest, ...hottest], truncated: true };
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

function ingestGecko(data: unknown, drafts: Map<string, Draft>): number {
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
    if (!address || drafts.has(address)) continue;
    const baseRel = str(obj(obj(rel.base_token).data).id);
    const quoteRel = str(obj(obj(rel.quote_token).data).id);
    const dexRel = str(obj(obj(rel.dex).data).id);
    const base = tokenFromIncluded(included.get(baseRel));
    const quote = tokenFromIncluded(included.get(quoteRel));
    const dexName = str(obj(obj(included.get(dexRel)).attributes).name) || prettyDex(dexRel);
    if (!base.mint) continue;
    drafts.set(address, {
      address,
      dexName,
      dexGroup: dexGroup(dexName),
      labels: [],
      base,
      quote,
      createdAt: fromIso(attrs.pool_created_at),
      liquidityUsd: num(attrs.reserve_in_usd),
      volume1h: num(obj(attrs.volume_usd).h1),
      volume24h: num(obj(attrs.volume_usd).h24),
      priceUsd: num(attrs.base_token_price_usd),
      change1h: num(obj(attrs.price_change_percentage).h1),
      change24h: num(obj(attrs.price_change_percentage).h24),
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
) {
  const row = obj(pair);
  if (str(row.chainId) && str(row.chainId) !== "solana") return;
  const address = str(row.pairAddress);
  const baseToken = obj(row.baseToken);
  const quoteToken = obj(row.quoteToken);
  const mint = str(baseToken.address);
  if (!address || !mint) return;
  const info = obj(row.info);
  const image = str(info.imageUrl);
  if (image.startsWith("http")) logos.set(mint, image);
  const labels = asArray(row.labels).map((label) => str(label)).filter(Boolean);
  const dexId = str(row.dexId);
  const existing = drafts.get(address);
  const market = {
    createdAt: fromMs(row.pairCreatedAt),
    liquidityUsd: num(obj(row.liquidity).usd),
    volume1h: num(obj(row.volume).h1),
    volume24h: num(obj(row.volume).h24),
    priceUsd: num(row.priceUsd),
    change1h: num(obj(row.priceChange).h1),
    change24h: num(obj(row.priceChange).h24),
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
    if (market.volume1h != null) existing.volume1h = market.volume1h;
    if (market.volume24h != null) existing.volume24h = market.volume24h;
    if (market.priceUsd != null) existing.priceUsd = market.priceUsd;
    if (market.change1h != null) existing.change1h = market.change1h;
    if (market.change24h != null) existing.change24h = market.change24h;
    if (existing.createdAt == null) existing.createdAt = market.createdAt;
    return;
  }

  if (geckoMints.has(mint)) {
    const sibling = [...drafts.values()].find((draft) => draft.base.mint === mint);
    if (sibling && !sibling.base.logo && image.startsWith("http")) sibling.base.logo = image;
    if (sibling && sibling.labels.length === 0 && labels.length > 0 && sibling.address === address) {
      sibling.labels = labels;
    }
    return;
  }

  drafts.set(address, {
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
  return "other";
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
