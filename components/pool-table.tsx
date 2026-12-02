"use client";

import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  Check,
  CircleDollarSign,
  Clock,
  Droplets,
  KeyRound,
  Percent,
  Repeat,
  Snowflake,
  Timer,
  TrendingUp,
} from "lucide-react";
import { TokenLogo } from "@/components/token-logo";
import { evaluate, score, type Filters, type SortKey } from "@/lib/criteria";
import {
  ageLabel,
  dirClass,
  feeLabel,
  pairLabel,
  pctChange,
  ratio,
  toneClass,
  usd,
} from "@/lib/format";
import type { Authority, Pool } from "@/lib/types";
import { cn } from "cn";

const SORTS: { id: SortKey; label: string }[] = [
  { id: "vol1h", label: "1h vol" },
  { id: "age", label: "Age" },
  { id: "ratio", label: "Vol/liq" },
  { id: "liq", label: "Liq" },
];

const iconProps = { size: 13, strokeWidth: 1.5, "aria-hidden": true as const };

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
    <section className="mt-8">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="micro text-quiet">Scanned · {pools.length}</h2>
        <div className="flex items-center gap-3">
          <span className="micro text-faint">Sort</span>
          {SORTS.map((sort) => (
            <button
              key={sort.id}
              type="button"
              onClick={() => onSort(sort.id)}
              className={cn(
                "text-[12px] tracking-[0.04em] uppercase",
                filters.sort === sort.id ? "text-brand" : "text-faint hover:text-quiet",
              )}
            >
              {sort.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto border-t-[0.5px] border-[#a7a79f4d]">
        <table className="w-full min-w-[932px] table-fixed border-separate border-spacing-0 text-left">
          <caption className="sr-only">Solana pools scanned for high-fee LP criteria</caption>
          <colgroup>
            <col className="w-[140px]" />
            <col className="w-[136px]" />
            <col className="w-[56px]" />
            <col className="w-[68px]" />
            <col className="w-[68px]" />
            <col className="w-[68px]" />
            <col className="w-[60px]" />
            <col className="w-[72px]" />
            <col className="w-[68px]" />
            <col className="w-[48px]" />
            <col className="w-[72px]" />
            <col className="w-[32px]" />
            <col className="w-[44px]" />
          </colgroup>
          <thead>
            <tr>
              <IconTh label="Token" className="sticky left-0 z-20 border-r-[0.5px] border-[#a7a79f4d] bg-background text-left">
                <span className="text-[11px] tracking-[0.55px] uppercase">Token</span>
              </IconTh>
              <IconTh label="DEX and pair">
                <Boxes {...iconProps} />
              </IconTh>
              <IconTh label="Pool age" align="right">
                <Clock {...iconProps} />
              </IconTh>
              <IconTh label="Liquidity" align="right">
                <Droplets {...iconProps} />
              </IconTh>
              <IconTh label="Volume, 1 hour" align="right">
                <Timer {...iconProps} />
              </IconTh>
              <IconTh label="Volume, 24 hours" align="right">
                <BarChart3 {...iconProps} />
              </IconTh>
              <IconTh label="24h volume divided by liquidity" align="right">
                <Repeat {...iconProps} />
              </IconTh>
              <IconTh label="Fee tier" align="right">
                <Percent {...iconProps} />
              </IconTh>
              <IconTh label="Estimated fee, 24h volume times fee" align="right">
                <CircleDollarSign {...iconProps} />
              </IconTh>
              <IconTh label="Mint authority and freeze authority">
                <span className="inline-flex items-center gap-1">
                  <KeyRound {...iconProps} />
                  <Snowflake {...iconProps} />
                </span>
              </IconTh>
              <IconTh label="Price change, 1h then 24h" align="right">
                <TrendingUp {...iconProps} />
              </IconTh>
              <IconTh label="DexScreener">
                <ArrowUpRight {...iconProps} />
              </IconTh>
              <IconTh label="Criteria passed" align="right">
                <Check {...iconProps} />
              </IconTh>
            </tr>
          </thead>
          <tbody>
            {pools.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-2 py-8 text-[13px] text-quiet">
                  No scanned pool matches this dex or search.
                </td>
              </tr>
            ) : (
              pools.map((pool) => {
                const checks = evaluate(pool, filters, now);
                const fit = score(checks);
                const tag = pairLabel(pool.labels) ?? (pool.feeKind === "dlmm" ? "DLMM" : null);
                const rowBg = fit.pass ? "bg-panel" : "bg-background group-hover:bg-panel";
                return (
                  <tr key={pool.address} className="group">
                    <Td className={cn("sticky left-0 z-10 border-r-[0.5px] border-[#a7a79f4d]", rowBg)}>
                      {fit.pass ? <span className="absolute inset-y-0 left-0 w-0.5 bg-up" /> : null}
                      <div className="flex items-center gap-2">
                        <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} size={20} />
                        <div className="min-w-0 leading-tight">
                          <div className="truncate text-[13px] tracking-[-0.02em] text-foreground">{pool.base.symbol}</div>
                          <div className="truncate text-[11px] text-quiet" title={pool.base.mint}>
                            {pool.base.name}
                          </div>
                        </div>
                      </div>
                    </Td>
                    <Td className={rowBg}>
                      <div className="truncate text-[12px] leading-tight text-foreground" title={pool.dexName}>
                        {pool.dexName}
                      </div>
                      <div className="truncate text-[11px] leading-tight text-quiet">
                        {tag ? `${tag} · ` : ""}
                        {pool.base.symbol}/{pool.quote.symbol}
                      </div>
                    </Td>
                    <Num pass={checks.age} passRow={fit.pass} title="Pool age">
                      {ageLabel(pool.createdAt, now)}
                    </Num>
                    <Num pass={checks.liq} passRow={fit.pass} title="Liquidity">
                      {usd(pool.liquidityUsd)}
                    </Num>
                    <Num pass={checks.vol} passRow={fit.pass} title="1h volume">
                      {usd(pool.volume1h)}
                    </Num>
                    <Num pass={null} passRow={fit.pass} title="24h volume">
                      {usd(pool.volume24h)}
                    </Num>
                    <Num pass={checks.ratio} passRow={fit.pass} title="24h volume / liquidity">
                      {ratio(pool.volLiq)}
                    </Num>
                    <Num
                      pass={checks.fee}
                      passRow={fit.pass}
                      title={pool.feeKind === "dlmm" ? "Meteora DLMM base fee" : "Fee tier"}
                    >
                      {feeLabel(pool)}
                    </Num>
                    <Num pass={checks.fee} passRow={fit.pass} title="Estimated fee over 24h">
                      {usd(pool.estFee24h)}
                    </Num>
                    <Td className={rowBg}>
                      <div className="flex items-center gap-1.5">
                        <AuthIcon kind="Mint" value={pool.mintAuth} />
                        <AuthIcon kind="Freeze" value={pool.freezeAuth} />
                      </div>
                    </Td>
                    <Td className={cn("text-right", rowBg)} title="1h change, then 24h">
                      <div className={cn("nums text-[11px] leading-tight", dirClass(pool.change1h))}>{pctChange(pool.change1h)}</div>
                      <div className={cn("nums text-[11px] leading-tight", dirClass(pool.change24h))}>{pctChange(pool.change24h)}</div>
                    </Td>
                    <Td className={rowBg}>
                      <a
                        href={pool.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${pool.base.symbol} on DexScreener`}
                        title="DexScreener"
                        className="inline-flex text-quiet hover:text-foreground"
                      >
                        <ArrowUpRight size={14} strokeWidth={1.5} />
                      </a>
                    </Td>
                    <Td
                      className={cn(
                        "nums text-right text-[12px]",
                        toneClass(fit.pass ? true : fit.total ? false : null),
                        rowBg,
                      )}
                      title={fit.pass ? "Clears every active filter" : `${fit.ok} of ${fit.total} active filters`}
                    >
                      {fit.pass ? "Pass" : `${fit.ok}/${fit.total}`}
                    </Td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-3xl text-[11px] leading-relaxed text-faint">
        Hover a column icon for its name. DLMM estimates use the base fee. Variable fee can run higher. Unknown fees fail the fee check.
      </p>
    </section>
  );
}

function AuthIcon({ kind, value }: { kind: "Mint" | "Freeze"; value: Authority }) {
  const word = value === "revoked" ? "revoked" : value === "active" ? "live" : "unknown";
  const tone = value === "revoked" ? "text-up" : value === "active" ? "text-down" : "text-faint";
  const Icon = kind === "Mint" ? KeyRound : Snowflake;
  return (
    <span title={`${kind} ${word}`} aria-label={`${kind} authority ${word}`} className={tone}>
      <Icon size={13} strokeWidth={1.5} />
    </span>
  );
}

function IconTh({
  label,
  align = "left",
  className,
  children,
}: {
  label: string;
  align?: "left" | "right";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <th
      scope="col"
      title={label}
      aria-label={label}
      className={cn(
        "cursor-help bg-background px-2 py-2 font-normal whitespace-nowrap text-faint",
        align === "right" ? "text-right" : "text-left",
        className,
      )}
    >
      <span className="inline-flex items-center">{children}</span>
    </th>
  );
}

function Td({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <td
      title={title}
      className={cn(
        "relative border-b-[0.5px] border-[#a7a79f4d] px-2 py-1.5 align-middle text-[12px] text-quiet",
        className,
      )}
    >
      {children}
    </td>
  );
}

function Num({
  children,
  pass,
  passRow,
  title,
}: {
  children: React.ReactNode;
  pass: boolean | null;
  passRow: boolean;
  title: string;
}) {
  return (
    <Td title={title} className={cn("nums text-right whitespace-nowrap", toneClass(pass), passRow ? "bg-panel" : "bg-background group-hover:bg-panel")}>
      {children}
    </Td>
  );
}
