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
  Shield,
  Snowflake,
  Timer,
  TrendingUp,
  Users,
  Lock,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ChainMark } from "@/components/chain-mark";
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
  const router = useRouter();
  return (
    <section className="mt-4">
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
        <table className="w-full min-w-[1480px] table-fixed border-separate border-spacing-0 text-left">
          <caption className="sr-only">Pools scanned for high-fee LP criteria</caption>
          <colgroup>
            <col className="w-[210px]" />
            <col className="w-[150px]" />
            <col className="w-[64px]" />
            <col className="w-[78px]" />
            <col className="w-[84px]" />
            <col className="w-[92px]" />
            <col className="w-[64px]" />
            <col className="w-[72px]" />
            <col className="w-[84px]" />
            <col className="w-[72px]" />
            <col className="w-[72px]" />
            <col className="w-[84px]" />
            <col className="w-[72px]" />
            <col className="w-[84px]" />
            <col className="w-[84px]" />
            <col className="w-[88px]" />
            <col className="w-[56px]" />
            <col className="w-[52px]" />
          </colgroup>
          <thead>
            <tr>
              <Head tip="Token" text="Token" className="sticky left-0 z-20 border-r-[0.5px] border-[#a7a79f4d] bg-background" />
              <Head tip="DEX and pair" text="Dex" icon={<Boxes {...iconProps} />} />
              <Head tip="Pool age" text="Age" icon={<Clock {...iconProps} />} />
              <Head tip="Liquidity / TVL" text="Liq" icon={<Droplets {...iconProps} />} />
              <Head tip="Volume in the last hour" text="Vol 1h" icon={<Timer {...iconProps} />} />
              <Head tip="Volume in the last 24 hours" text="Vol 24h" icon={<BarChart3 {...iconProps} />} />
              <Head tip="24h volume divided by liquidity" text="V/L" icon={<Repeat {...iconProps} />} />
              <Head tip="Fee tier. DLMM passes even when the base fee is lower." text="Fee" icon={<Percent {...iconProps} />} />
              <Head tip="Estimated fee, 24h volume times fee" text="Est fee" icon={<CircleDollarSign {...iconProps} />} />
              <Head tip="Mint and freeze authority. n/a on EVM chains." text="Auth" icon={<KeyRound {...iconProps} />} />
              <Head tip="RugCheck score. Higher normalised score and danger risks are worse. n/a when the API has no report." text="Rug" icon={<Shield {...iconProps} />} />
              <Head tip="Holder count" text="Holders" icon={<Users {...iconProps} />} />
              <Head tip="Top 10 holders as a percent of supply" text="Top10" icon={<UserRound {...iconProps} />} />
              <Head tip="Percent of LP locked. Burned and unlocked are split only when the source reports them." text="LP lock" icon={<Lock {...iconProps} />} />
              <Head tip="Distinct wallets with a liquidity position. Counted for Meteora DLMM. n/a when a free source has no count." text="Farmers" icon={<Users {...iconProps} />} />
              <Head tip="Price change, 1h then 24h" text="Δ Price" icon={<TrendingUp {...iconProps} />} />
              <Head tip="DexScreener" text="Link" icon={<ArrowUpRight {...iconProps} />} />
              <Head tip="How many active filters this pool clears" text="Fit" icon={<Check {...iconProps} />} />
            </tr>
          </thead>
          <tbody>
            {pools.length === 0 ? (
              <tr>
                <td colSpan={18} className="px-2 py-6 text-[12px] text-quiet">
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
                  <tr
                    key={`${pool.chain}:${pool.address}`}
                    className="group cursor-pointer"
                    onClick={() => router.push(`/pool/${pool.chain}/${pool.address}`)}
                  >
                    <Td className={cn("sticky left-0 z-10 border-r-[0.5px] border-[#a7a79f4d]", rowBg)}>
                      {fit.pass ? <span className="absolute inset-y-0 left-0 w-0.5 bg-up" /> : null}
                      <div className="flex items-center gap-2">
                        <span title={pool.chain}><ChainMark id={pool.chain} size={14} /></span>
                        <TokenLogo src={pool.base.logo} symbol={pool.base.symbol} size={16} />
                        <div className="min-w-0 leading-tight">
                          <div className="truncate text-[12px] tracking-[-0.02em] text-foreground">{pool.base.symbol}</div>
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
                      {pool.mintAuth === "na" ? (
                        <span className="text-faint" title="Mint and freeze checks are for Solana mints">n/a</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <AuthIcon kind="Mint" value={pool.mintAuth} />
                          <AuthIcon kind="Freeze" value={pool.freezeAuth} />
                        </div>
                      )}
                    </Td>
                    <Td className={rowBg} title={rugTip(pool)}>
                      <span className={`inline-flex items-center gap-1 ${rugClass(pool.rugLevel)}`}>
                        <Shield size={13} strokeWidth={1.5} />
                        <span className="nums">{pool.rugScore == null ? "n/a" : Math.round(pool.rugScore)}</span>
                      </span>
                    </Td>
                    <Num pass={null} passRow={fit.pass} title="Holder count">
                      {compactCount(pool.holderCount)}
                    </Num>
                    <Num pass={null} passRow={fit.pass} title="Top 10 holders, percent of supply">
                      {pct(pool.top10Pct)}
                    </Num>
                    <Num pass={null} passRow={fit.pass} title="LP locked percent">
                      {pct(pool.lpLockedPct)}
                    </Num>
                    <Num pass={null} passRow={fit.pass} title="Distinct LP wallets">
                      {compactCount(pool.farmers)}
                    </Num>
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
                        onClick={(event) => event.stopPropagation()}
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

function Head({
  tip,
  text,
  icon,
  className,
}: {
  tip: string;
  text: string;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      scope="col"
      title={tip}
      aria-label={tip}
      className={cn("cursor-help bg-background px-2 py-2 text-left whitespace-nowrap text-faint", className)}
    >
      <span className="micro inline-flex items-center gap-1">
        {icon}
        {text}
      </span>
    </th>
  );
}

function rugClass(level: Pool["rugLevel"]) {
  if (level === "good") return "text-up";
  if (level === "warn") return "text-brand";
  if (level === "danger") return "text-down";
  return "text-faint";
}

function rugTip(pool: Pool) {
  if (pool.rugLevel === "na") return "No RugCheck or GoPlus score for this token";
  const risks = pool.rugRisks.slice(0, 3).map((risk) => `${risk.level}: ${risk.name}`).join(" · ");
  return `Score ${pool.rugScore ?? "n/a"}${risks ? `. ${risks}` : ""}`;
}

function pct(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)}%`;
}

function compactCount(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

function Td({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <td
      title={title}
      className={cn(
        "relative border-b-[0.5px] border-[#a7a79f4d] px-1.5 py-0.5 align-middle text-[11px] text-quiet",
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
