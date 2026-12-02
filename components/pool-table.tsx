"use client";

import { TokenLogo } from "@/components/token-logo";
import { evaluate, score, type Filters, type SortKey } from "@/lib/criteria";
import {
  ageLabel,
  dirClass,
  feeKindLabel,
  feeLabel,
  pairLabel,
  pctChange,
  ratio,
  toneClass,
  usd,
} from "@/lib/format";
import type { Pool } from "@/lib/types";
import { cn } from "cn";

const SORTS: { id: SortKey; label: string }[] = [
  { id: "vol1h", label: "1h vol" },
  { id: "age", label: "Age" },
  { id: "ratio", label: "Vol/liq" },
  { id: "liq", label: "Liq" },
];

export function PoolTable({
  pools,
  filters,
  onSort,
  now,
}: {
  pools: Pool[];
  filters: Filters;
  onSort: (sort: SortKey) => void;
  now: number;
}) {
  return (
    <section className="mt-12">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="micro text-quiet">Scanned · {pools.length}</h2>
          <p className="mt-1 text-[13px] text-quiet">Every pool from this pass. Color is the filter, not the price.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="micro text-faint">Sort</span>
          {SORTS.map((sort) => (
            <button
              key={sort.id}
              type="button"
              onClick={() => onSort(sort.id)}
              className={cn("micro", filters.sort === sort.id ? "text-foreground" : "text-faint hover:text-quiet")}
            >
              {sort.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto border-t-[0.5px] border-[#a7a79f4d]">
        <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-left">
          <caption className="sr-only">Solana pools scanned for high-fee LP criteria</caption>
          <thead>
            <tr>
              <Th className="sticky left-0 z-20 border-r-[0.5px] border-[#a7a79f4d] bg-background">Token</Th>
              <Th>Dex / pair</Th>
              <Th className="text-right">Age</Th>
              <Th className="text-right">Liquidity</Th>
              <Th className="text-right">Vol 1h</Th>
              <Th className="text-right">Vol 24h</Th>
              <Th className="text-right">Vol / liq</Th>
              <Th className="text-right">Fee</Th>
              <Th className="text-right">Est. fee 24h</Th>
              <Th>Mint / freeze</Th>
              <Th className="text-right">Change</Th>
              <Th>Link</Th>
              <Th className="text-right">Fit</Th>
            </tr>
          </thead>
          <tbody>
            {pools.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-3 py-10 text-sm text-quiet">
                  No scanned pool matches this dex or search.
                </td>
              </tr>
            ) : (
              pools.map((pool) => {
                const checks = evaluate(pool, filters, now);
                const fit = score(checks);
                const tag = pairLabel(pool.labels) ?? (pool.feeKind === "dlmm" ? "DLMM" : null);
                return (
                  <tr key={pool.address} data-pass={fit.pass} className="group">
                    <Td
                      className={cn(
                        "sticky left-0 z-10 border-r-[0.5px] border-[#a7a79f4d]",
                        fit.pass ? "bg-panel" : "bg-background group-hover:bg-panel",
                      )}
                    >
                      {fit.pass ? <span className="absolute inset-y-0 left-0 w-0.5 bg-up" /> : null}
                      <div className="flex items-center gap-2.5">
                        <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} />
                        <div className="min-w-0">
                          <div className="truncate text-[14px] tracking-[-0.02em] text-foreground">{pool.base.symbol}</div>
                          <div className="max-w-[160px] truncate text-[12px] text-quiet" title={pool.base.mint}>
                            {pool.base.name}
                          </div>
                        </div>
                      </div>
                    </Td>
                    <Td className={fit.pass ? "bg-panel" : "group-hover:bg-panel"}>
                      <div className="text-[13px] text-foreground">{pool.dexName}</div>
                      <div className="text-[12px] text-quiet">
                        {tag ? `${tag} · ` : ""}
                        {pool.base.symbol}/{pool.quote.symbol}
                      </div>
                    </Td>
                    <Num pass={checks.age} passRow={fit.pass}>
                      {ageLabel(pool.createdAt, now)}
                    </Num>
                    <Num pass={checks.liq} passRow={fit.pass}>
                      {usd(pool.liquidityUsd)}
                    </Num>
                    <Num pass={checks.vol} passRow={fit.pass}>
                      {usd(pool.volume1h)}
                    </Num>
                    <Num pass={null} passRow={fit.pass}>
                      {usd(pool.volume24h)}
                    </Num>
                    <Num pass={checks.ratio} passRow={fit.pass}>
                      {ratio(pool.volLiq)}
                    </Num>
                    <Num pass={checks.fee} passRow={fit.pass}>
                      <span className="block">{feeLabel(pool)}</span>
                      {feeKindLabel(pool.feeKind) && pool.feePct != null ? (
                        <span className="micro text-faint">{feeKindLabel(pool.feeKind)} base</span>
                      ) : null}
                    </Num>
                    <Num pass={checks.fee} passRow={fit.pass}>
                      {usd(pool.estFee24h)}
                    </Num>
                    <Td className={cn(toneClass(checks.auth), fit.pass ? "bg-panel" : "group-hover:bg-panel")}>
                      <div>mint {authWord(pool.mintAuth)}</div>
                      <div>freeze {authWord(pool.freezeAuth)}</div>
                    </Td>
                    <Td className={cn("text-right", fit.pass ? "bg-panel" : "group-hover:bg-panel")}>
                      <div className={dirClass(pool.change1h)}>
                        <span className="micro mr-1 text-faint">1h</span>
                        {pctChange(pool.change1h)}
                      </div>
                      <div className={dirClass(pool.change24h)}>
                        <span className="micro mr-1 text-faint">24h</span>
                        {pctChange(pool.change24h)}
                      </div>
                    </Td>
                    <Td className={fit.pass ? "bg-panel" : "group-hover:bg-panel"}>
                      <a
                        href={pool.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[12px] text-quiet hover:text-foreground"
                      >
                        DexScreener
                      </a>
                    </Td>
                    <Td className={cn("text-right", toneClass(fit.pass ? true : fit.total ? false : null), fit.pass ? "bg-panel" : "group-hover:bg-panel")}>
                      {fit.pass ? "Pass" : `${fit.ok}/${fit.total}`}
                    </Td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-faint">
        DLMM fee and the 24h estimate use the base fee only. Variable fee can run higher. PumpSwap and any pool whose tier could not be read stay unknown, and unknown fails the fee check.
      </p>
    </section>
  );
}

function authWord(value: Pool["mintAuth"]): string {
  if (value === "revoked") return "revoked";
  if (value === "active") return "live";
  return "unknown";
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        "micro bg-background px-3 py-3 font-normal whitespace-nowrap text-faint",
        className,
      )}
    >
      {children}
    </th>
  );
}

function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={cn("relative border-b-[0.5px] border-[#a7a79f4d] px-3 py-3 align-middle text-[13px] text-quiet", className)}>
      {children}
    </td>
  );
}

function Num({
  children,
  pass,
  passRow,
}: {
  children: React.ReactNode;
  pass: boolean | null;
  passRow: boolean;
}) {
  return (
    <Td className={cn("nums text-right whitespace-nowrap", toneClass(pass), passRow ? "bg-panel" : "group-hover:bg-panel")}>
      {children}
    </Td>
  );
}
