import { createRequire } from "node:module";
import { b58encode } from "@/lib/base58";
import { chainById } from "@/lib/chains";
import { pullJson } from "@/lib/enrich";

export type Swimmer = {
  wallet: string;
  positions: number;
  valueUsd: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  inRange: boolean;
  feesUsd: number | null;
  age: null;
};

export type SwimmerList = {
  status: "ok" | "na" | "error" | "loading";
  count: number | null;
  swimmers: Swimmer[];
  message: string;
  scannedAt: number;
};

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const DLMM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo";
const CPMM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";
const POSITION = "LgkNAEYaVX3";
const TTL = 60_000;
const cache = new Map<string, { at: number; value: SwimmerList }>();

export async function loadSwimmers(chainId: string, address: string): Promise<SwimmerList> {
  const key = `${chainId}:${address}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const chain = chainById(chainId);
  let value: SwimmerList;
  if (!chain || chain.kind !== "solana") {
    value = empty("na", "n/a for this pool type");
  } else {
    try {
      value = await loadSolana(address);
    } catch (error) {
      value = empty("error", error instanceof Error ? error.message : "Public RPC did not return positions.");
    }
  }
  if (value.status !== "error") cache.set(key, { at: Date.now(), value });
  return value;
}

async function loadSolana(address: string): Promise<SwimmerList> {
  const account = await rpc("getAccountInfo", [address, { encoding: "base64" }]);
  const value = obj(account).value;
  if (!value) return empty("error", "Pool account was not found on the public RPC.");
  const owner = str(obj(value).owner);
  if (owner === DLMM) return loadDlmm(address);
  if (owner === CPMM) return loadCpmm(address, accountData(value));
  return empty("na", "n/a for this pool type");
}

async function loadDlmm(address: string): Promise<SwimmerList> {
  const [meta, accounts, pair] = await Promise.all([
    pullJson(`https://pool-discovery-api.datapi.meteora.ag/pools?query=${address}&page_size=1`),
    rpc("getProgramAccounts", [
      DLMM,
      {
        encoding: "base64",
        dataSlice: { offset: 0, length: 7920 },
        filters: [
          { memcmp: { offset: 8, bytes: address } },
          { memcmp: { offset: 0, bytes: POSITION } },
        ],
      },
    ]),
    rpc("getAccountInfo", [address, { encoding: "base64" }]),
  ]);
  const row = asArray(obj(meta).data).map(obj).find((item) => str(item.pool_address) === address) ?? null;
  const tokenX = obj(row?.token_x);
  const tokenY = obj(row?.token_y);
  const priceX = num(tokenX.price);
  const priceY = num(tokenY.price);
  const decX = num(tokenX.decimals) ?? 0;
  const decY = num(tokenY.decimals) ?? 0;
  const pairRaw = accountData(obj(pair).value);
  const activeId = pairRaw && pairRaw.length > 82 ? pairRaw.readInt32LE(76) : null;
  const binStep = pairRaw && pairRaw.length > 82 ? pairRaw.readUInt16LE(80) : null;
  if (!Array.isArray(accounts)) return empty("error", "Public RPC did not return position accounts.");

  const positions = accounts
    .map((item) => decodePosition(item))
    .filter((row): row is Position => row != null && row.shares.some((share) => share > 0n));

  const indexes = new Set<number>();
  for (const position of positions) {
    position.shares.forEach((share, index) => {
      if (share > 0n) indexes.add(Math.floor((position.lower + index) / 70));
    });
  }
  const ordered = [...indexes].sort((a, b) => {
    const mid = (index: number) => index * 70 + 35;
    return Math.abs(mid(a) - (activeId ?? 0)) - Math.abs(mid(b) - (activeId ?? 0));
  });
  const bins = await loadBins(address, ordered.slice(0, 80));
  const grouped = new Map<string, Swimmer & { known: boolean }>();

  for (const position of positions) {
    let value = 0;
    let known = priceX != null && priceY != null;
    let fees = 0;
    for (let index = 0; index < position.shares.length; index += 1) {
      const share = position.shares[index];
      if (share <= 0n) continue;
      const binId = position.lower + index;
      const bin = bins.get(binId);
      if (!bin || bin.supply <= 0n) {
        known = false;
        continue;
      }
      const x = Number((bin.x * share) / bin.supply) / 10 ** decX;
      const y = Number((bin.y * share) / bin.supply) / 10 ** decY;
      if (priceX != null && priceY != null) value += x * priceX + y * priceY;
    }
    if (priceX != null) fees += (Number(position.feeX) / 10 ** decX) * priceX;
    if (priceY != null) fees += (Number(position.feeY) / 10 ** decY) * priceY;
    const current = grouped.get(position.owner) ?? {
      wallet: position.owner,
      positions: 0,
      valueUsd: 0,
      minPrice: null,
      maxPrice: null,
      inRange: false,
      feesUsd: 0,
      age: null,
      known: true,
    };
    current.positions += 1;
    current.known = current.known && known;
    current.valueUsd = (current.valueUsd ?? 0) + value;
    current.feesUsd = (current.feesUsd ?? 0) + fees;
    const min = binStep ? binPrice(position.lower, binStep) : null;
    const max = binStep ? binPrice(position.upper, binStep) : null;
    if (min != null) current.minPrice = current.minPrice == null ? min : Math.min(current.minPrice, min);
    if (max != null) current.maxPrice = current.maxPrice == null ? max : Math.max(current.maxPrice, max);
    if (activeId != null && position.lower <= activeId && activeId <= position.upper) current.inRange = true;
    grouped.set(position.owner, current);
  }

  const swimmers = [...grouped.values()]
    .map((row) => ({
      wallet: row.wallet,
      positions: row.positions,
      valueUsd: row.known ? row.valueUsd : null,
      minPrice: row.minPrice,
      maxPrice: row.maxPrice,
      inRange: row.inRange,
      feesUsd: priceX != null && priceY != null ? row.feesUsd : null,
      age: null as null,
    }))
    .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  return {
    status: "ok",
    count: swimmers.length,
    swimmers,
    message: `${positions.length} positions with liquidity, of ${accounts.length} position accounts. Value is the position's liquidity share divided by each bin's supply, times that bin's reserves and token price. Unclaimed fees are the pending fee amounts on the position. Age is n/a; the account stores no creation time.`,
    scannedAt: Date.now(),
  };
}

async function loadCpmm(address: string, data: Buffer | null): Promise<SwimmerList> {
  if (!data || data.length < 168) return empty("na", "n/a for this pool type");
  const lpMint = b58encode(data.subarray(136, 168));
  const [largest, supply, market] = await Promise.all([
    rpc("getTokenLargestAccounts", [lpMint]),
    rpc("getTokenSupply", [lpMint]).catch(() => null),
    pullJson(`https://api.dexscreener.com/latest/dex/pairs/solana/${address}`),
  ]);
  const holders = asArray(obj(largest).value);
  if (!holders.length) return empty("na", "n/a for this pool type");
  const accounts = holders.map((row) => str(obj(row).address)).filter(Boolean);
  const parsed = await rpc("getMultipleAccounts", [accounts, { encoding: "jsonParsed" }]).catch(() => null);
  const uiSupply = num(obj(obj(supply).value).uiAmount) ?? num(obj(obj(supply).value).uiAmountString);
  const tvl = num(obj(obj(asArray(obj(market).pairs)[0]).liquidity).usd);
  const swimmers: Swimmer[] = asArray(obj(parsed).value).map((item, index) => {
    const info = obj(obj(obj(item).data).parsed);
    const token = obj(info.info);
    const amount = num(obj(token.tokenAmount).uiAmount);
    const wallet = str(token.owner) || accounts[index] || "";
    const value = amount != null && uiSupply && tvl ? (amount / uiSupply) * tvl : null;
    return {
      wallet,
      positions: 1,
      valueUsd: value,
      minPrice: null,
      maxPrice: null,
      inRange: false,
      feesUsd: null,
      age: null,
    };
  }).filter((row) => row.wallet);
  swimmers.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  return {
    status: "ok",
    count: swimmers.length,
    swimmers,
    message: "Largest Raydium CPMM LP-token accounts. Value is that balance's share of pool TVL. This is not a full farmer list, and unclaimed fees are n/a.",
    scannedAt: Date.now(),
  };
}

type Position = { owner: string; lower: number; upper: number; shares: bigint[]; feeX: bigint; feeY: bigint };

function decodePosition(value: unknown): Position | null {
  const data = accountData(obj(value).account);
  if (!data || data.length < 7920) return null;
  const owner = b58encode(data.subarray(40, 72));
  const shares: bigint[] = [];
  for (let index = 0; index < 70; index += 1) shares.push(u128(data, 72 + index * 16));
  let feeX = 0n;
  let feeY = 0n;
  for (let index = 0; index < 70; index += 1) {
    const offset = 4552 + index * 48;
    feeX += data.readBigUInt64LE(offset + 32);
    feeY += data.readBigUInt64LE(offset + 40);
  }
  return {
    owner,
    lower: data.readInt32LE(7912),
    upper: data.readInt32LE(7916),
    shares,
    feeX,
    feeY,
  };
}

async function loadBins(pool: string, indexes: number[]) {
  const map = new Map<number, { x: bigint; y: bigint; supply: bigint }>();
  if (!indexes.length) return map;
  const { PublicKey } = solana() as {
    PublicKey: new (value: string) => { toBuffer(): Buffer };
  } & { PublicKey: { findProgramAddressSync(seeds: (Uint8Array | Buffer)[], program: unknown): [{ toBase58(): string }] } };
  const program = new PublicKey(DLMM);
  const poolKey = new PublicKey(pool);
  const keys = indexes.map((index) => {
    const buf = Buffer.alloc(8);
    buf.writeBigInt64LE(BigInt(index));
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("bin_array"), poolKey.toBuffer(), buf], program);
    return { index, pda: pda.toBase58() };
  });
  for (let start = 0; start < keys.length; start += 20) {
    const chunk = keys.slice(start, start + 20);
    const result = await rpc("getMultipleAccounts", [chunk.map((item) => item.pda), { encoding: "base64" }]);
    asArray(obj(result).value).forEach((item, offset) => {
      const data = accountData(item);
      const index = chunk[offset]?.index;
      if (!data || index == null || data.length < 56 + 70 * 144) return;
      const lower = index * 70;
      for (let bin = 0; bin < 70; bin += 1) {
        const at = 56 + bin * 144;
        map.set(lower + bin, {
          x: data.readBigUInt64LE(at),
          y: data.readBigUInt64LE(at + 8),
          supply: u128(data, at + 32),
        });
      }
    });
  }
  return map;
}

function solana() {
  const require = createRequire(process.cwd() + "/package.json");
  return require("@solana/web3.js") as {
    PublicKey: (new (value: string) => { toBuffer(): Buffer }) & {
      findProgramAddressSync(seeds: (Uint8Array | Buffer)[], program: unknown): [{ toBase58(): string }];
    };
  };
}

function binPrice(binId: number, step: number) {
  return (1 + step / 10_000) ** binId;
}

function u128(data: Buffer, offset: number) {
  return data.readBigUInt64LE(offset) + (data.readBigUInt64LE(offset + 8) << 64n);
}

function accountData(value: unknown): Buffer | null {
  const data = obj(value).data;
  const encoded = Array.isArray(data) ? String(data[0] ?? "") : "";
  if (!encoded) return null;
  return Buffer.from(encoded, "base64");
}

async function rpc(method: string, params: unknown): Promise<unknown> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(25_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message || "RPC error");
  return json.result ?? null;
}

function empty(status: SwimmerList["status"], message: string): SwimmerList {
  return { status, count: status === "ok" ? 0 : null, swimmers: [], message, scannedAt: Date.now() };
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
