# Moverse

Personal Solana LP scanner. It watches new and trending pools and marks the ones that look like high-fee liquidity opportunities.

A pool clears the default filter when all of these are true:

- younger than 24 hours
- at least $50k liquidity
- 24h volume at least 10× liquidity
- at least $50k volume in the last hour
- fee tier at least 0.25%, or a Meteora DLMM pool
- mint authority and freeze authority both revoked

Every scanned pool stays in the table. Green cells pass the current filter, red cells miss it. Pools that clear every active filter also show up as alert cards. Thresholds, the DEX filter, and an optional browser notification plus sound are in the page.

## Run

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:4317](http://127.0.0.1:4317) for the landing page and [http://127.0.0.1:4317/explore](http://127.0.0.1:4317/explore) for the pool table. A row opens `/pool/<chain>/<address>`. The explore page refetches about once a minute.

Chains: Solana, Ethereum, BNB Chain, Base, HyperEVM, Robinhood Chain, and Elysium. A chain with an empty public feed stays in the filter and is marked "no data yet".

No API keys. The server route reads:

- [DexScreener](https://api.dexscreener.com) token profiles, boosts, and pair data
- [GeckoTerminal](https://api.geckoterminal.com) new and trending Solana pools
- the public Solana RPC `https://api.mainnet-beta.solana.com` for mint/freeze authority and fee tier

Responses are cached in the server process (about 45 seconds for a full scan, 10 minutes for chain reads) so a refresh does not stampede the public APIs. Set `SOLANA_RPC_URL` if you want a different RPC.

Fee tiers are read from the pool account when the layout is known (Raydium AMM v4, CPMM, CLMM, Orca Whirlpool, Meteora DLMM base fee). Anything else, including PumpSwap's dynamic fee, is shown as `unknown` and fails the fee check. DLMM estimates use the base fee only; the variable fee can be higher.

The pool page for a Meteora DLMM pair fills the left panel, the position form, and the explore Meteora table from Meteora's public discovery API (`pool-discovery-api.datapi.meteora.ag`), the DLMM data API, on-chain bins via `@meteora-ag/dlmm`, and a Jupiter quote. A field the feed does not publish is shown as `n/a`. Raydium and EVM pools keep the same layout and leave DLMM-only rows as `n/a`. There is no wallet connection: the yellow button opens the pool on Meteora. Global settings stay in `localStorage`.
