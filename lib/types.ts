export type DexGroup =
  | "raydium"
  | "meteora"
  | "orca"
  | "pumpswap"
  | "pumpfun"
  | "other";

export type FeeKind = "fixed" | "dlmm" | "unknown";

export type Authority = "revoked" | "active" | "unknown";

export type PoolToken = {
  mint: string;
  symbol: string;
  name: string;
  logo: string | null;
};

export type Pool = {
  address: string;
  dexName: string;
  dexGroup: DexGroup;
  labels: string[];
  base: PoolToken;
  quote: { mint: string; symbol: string; name: string };
  createdAt: number | null;
  liquidityUsd: number | null;
  volume1h: number | null;
  volume24h: number | null;
  volLiq: number | null;
  feePct: number | null;
  feeKind: FeeKind;
  estFee24h: number | null;
  priceUsd: number | null;
  change1h: number | null;
  change24h: number | null;
  mintAuth: Authority;
  freezeAuth: Authority;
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
  pools: Pool[];
};
