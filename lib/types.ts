import type { ChainId } from "@/lib/chains";

export type DexGroup =
  | "raydium"
  | "meteora"
  | "orca"
  | "pumpswap"
  | "pumpfun"
  | "uniswap"
  | "pancake"
  | "aerodrome"
  | "other";

export type FeeKind = "fixed" | "dlmm" | "unknown";

export type Authority = "revoked" | "active" | "unknown" | "na";

export type RugLevel = "good" | "warn" | "danger" | "na";

export type RugRisk = { name: string; level: string; description: string };

export type ChainStatus = {
  id: ChainId;
  name: string;
  pools: number;
  status: "ok" | "empty";
};

export type PoolToken = {
  mint: string;
  symbol: string;
  name: string;
  logo: string | null;
};

export type Pool = {
  chain: ChainId;
  address: string;
  dexName: string;
  dexGroup: DexGroup;
  labels: string[];
  base: PoolToken;
  quote: { mint: string; symbol: string; name: string };
  createdAt: number | null;
  liquidityUsd: number | null;
  volume5m: number | null;
  volume1h: number | null;
  volume6h: number | null;
  volume24h: number | null;
  volLiq: number | null;
  feePct: number | null;
  feeKind: FeeKind;
  estFee1h: number | null;
  estFee24h: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  change5m: number | null;
  change1h: number | null;
  change24h: number | null;
  mintAuth: Authority;
  freezeAuth: Authority;
  rugScore: number | null;
  rugLevel: RugLevel;
  rugRisks: RugRisk[];
  holderCount: number | null;
  top10Pct: number | null;
  devPct: number | null;
  lpLockedPct: number | null;
  farmers: number | null;
  url: string;
};

export type ScanSources = {
  gecko: boolean;
  dexscreener: boolean;
  rpc: boolean;
};

export type ScanResult = {
  scannedAt: number;
  durationMs: number;
  warnings: string[];
  sources: ScanSources;
  truncated: boolean;
  chains: ChainStatus[];
  pools: Pool[];
};
