export type ChainId =
  | "solana"
  | "ethereum"
  | "bsc"
  | "base"
  | "hyperevm"
  | "robinhood"
  | "elysium";

export type ChainKind = "solana" | "evm";

export type ChainInfo = {
  id: ChainId;
  name: string;
  short: string;
  gecko: string;
  dex: string;
  kind: ChainKind;
  /** GoPlus chain id. Missing means that API has no feed for this chain. */
  goplus: string | null;
  color: string;
};

export const CHAINS: ChainInfo[] = [
  { id: "solana", name: "Solana", short: "SOL", gecko: "solana", dex: "solana", kind: "solana", goplus: null, color: "#9945FF" },
  { id: "ethereum", name: "Ethereum", short: "ETH", gecko: "eth", dex: "ethereum", kind: "evm", goplus: "1", color: "#627EEA" },
  { id: "bsc", name: "BNB Chain", short: "BNB", gecko: "bsc", dex: "bsc", kind: "evm", goplus: "56", color: "#F3BA2F" },
  { id: "base", name: "Base", short: "BASE", gecko: "base", dex: "base", kind: "evm", goplus: "8453", color: "#0052FF" },
  { id: "hyperevm", name: "HyperEVM", short: "HYPE", gecko: "hyperevm", dex: "hyperliquid", kind: "evm", goplus: null, color: "#97FCE4" },
  { id: "robinhood", name: "Robinhood Chain", short: "ROBIN", gecko: "robinhood", dex: "robinhood", kind: "evm", goplus: "4663", color: "#CCFF00" },
  { id: "elysium", name: "Elysium", short: "ELYS", gecko: "elysium", dex: "elysium", kind: "evm", goplus: null, color: "#7C6CFF" },
];

const BY_ID = new Map(CHAINS.map((chain) => [chain.id, chain]));
const BY_DEX = new Map(CHAINS.map((chain) => [chain.dex, chain]));

export function chainById(id: string): ChainInfo | null {
  return BY_ID.get(id as ChainId) ?? null;
}

export function chainFromDex(chainId: string): ChainInfo | null {
  return BY_DEX.get(chainId) ?? BY_ID.get(chainId as ChainId) ?? null;
}

export function isChainId(id: string): id is ChainId {
  return BY_ID.has(id as ChainId);
}
