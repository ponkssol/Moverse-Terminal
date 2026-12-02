"use client";

import { useState } from "react";
import type { MeteoraPool } from "@/lib/meteora";
import type { PoolDetail } from "@/lib/detail";
import { usd } from "@/lib/format";

export function DlmmLeft({ data, now }: { data: PoolDetail | null; now: number }) {
  const pool = data?.meteora ?? null;
  const [tokenSide, setTokenSide] = useState<"x" | "y">("x");
  const [advanced, setAdvanced] = useState(false);
  const [zoom, setZoom] = useState(1);
  if (!pool) {
    const row = data?.pool;
    return (
      <aside className="w-[300px] shrink-0 overflow-y-auto border-r-[0.5px] border-[#a7a79f4d] px-3 py-2 text-[12px] max-lg:w-full">
        <p className="text-[13px]">{row ? `${row.base.symbol}-${row.quote.symbol}` : "Pool"}</p>
        <p className="text-[11px] text-quiet">Fee: n/a • Bin Step: n/a</p>
        <Field label="Current pool price" value={row?.priceUsd == null ? "n/a" : `$${row.priceUsd}`} />
        <Field label="Total value locked" value={usd(row?.liquidityUsd ?? null)} />
        <Field label="24h fees" value="n/a" />
        <Field label="Bin step" value="n/a" />
        <Field label="Base fee" value="n/a" />
        <Field label="Dynamic fee" value="n/a" />
        <Field label="Max fee" value="n/a" />
        <Field label="Volume" value={usd(row?.volume24h ?? null)} />
        <Field label="Holders" value={row?.holderCount == null ? "n/a" : row.holderCount.toLocaleString()} />
        <p className="mt-3 text-[11px] text-faint">DLMM bins, active TVL, and position costs are n/a on this DEX.</p>
      </aside>
    );
  }
  const token = tokenSide === "x" ? pool.tokenX : pool.tokenY;
  const bins = zoomBins(pool.bins, pool.activeBinId, zoom);
  return (
    <aside className="w-[300px] shrink-0 overflow-y-auto border-r-[0.5px] border-[#a7a79f4d] px-3 py-2 text-[12px] max-lg:w-full max-lg:max-h-[70vh]">
      <p className="text-[13px] text-foreground">{pool.name}</p>
      <p className="text-[11px] text-quiet">Fee: {fmtPct(pool.baseFeePct)} • Bin Step: {pool.binStep ?? "n/a"}</p>
      <Field label="Current pool price" value={pool.price == null ? "n/a" : `${fmtPx(pool.price)} ${pool.tokenY?.symbol ?? ""}/${pool.tokenX?.symbol ?? ""}`} />
      <Field label="Total value locked" value={usd(pool.tvl)} />
      <TokenRow symbol={pool.tokenX?.symbol} mint={pool.tokenX?.address} amount={pool.reserveX} share={pool.shareX} />
      <TokenRow symbol={pool.tokenY?.symbol} mint={pool.tokenY?.address} amount={pool.reserveY} share={pool.shareY} />
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between">
          <span className="micro text-faint">Liquidity distribution</span>
          <span className="flex gap-1">
            <button type="button" className="h-5 w-5 border-[0.5px] border-[#a7a79f4d]" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Zoom in">+</button>
            <button type="button" className="h-5 w-5 border-[0.5px] border-[#a7a79f4d]" onClick={() => setZoom((z) => Math.max(0.5, z - 0.5))} aria-label="Zoom out">−</button>
          </span>
        </div>
        <BinChart bins={bins} active={pool.activeBinId} xSymbol={pool.tokenX?.symbol ?? "X"} ySymbol={pool.tokenY?.symbol ?? "Y"} />
      </div>
      <Field label="24h fees" value={`${usd(pool.fees24h)} ${chg(pool.fees24hChange)}`} />
      <Field label="24h fees/TVL" value={`${fmtPct(pool.feesTvl)} ${chg(pool.feesTvlChange)}`} />
      <Field label="Bin step" value={pool.binStep == null ? "n/a" : String(pool.binStep)} />
      <Field label="Base fee" value={fmtPct(pool.baseFeePct)} />
      <Field label="Dynamic fee" value={fmtPct(pool.dynamicFeePct)} />
      <Field label="Total trading fee" value={fmtPct(pool.totalFeePct)} />
      <Field label="Max fee" value={fmtPct(pool.maxFeePct)} />
      <Field label="Protocol fee" value={fmtPct(pool.protocolFeePct)} />
      <Field label="Fee collection token" value={pool.feeMode === "both" ? "Base + Quote" : pool.feeMode || "n/a"} />
      <Field label="Limit order bonus" value="n/a" />
      <div className="mt-3">
        <Field label="Volume" value={usd(pool.volume24h)} />
        <VolumeBars days={pool.volumeDays} />
      </div>
      <div className="mt-3">
        <p className="micro text-faint">TVL distribution</p>
        <div className="mt-1 flex h-2 overflow-hidden bg-[#1c1c1c]">
          <div style={{ width: `${pool.shareX ?? 0}%`, background: "#F5C518" }} title={pool.tokenX?.symbol} />
          <div style={{ width: `${pool.shareY ?? 0}%`, background: "#7ec8e3" }} title={pool.tokenY?.symbol} />
        </div>
        <p className="mt-1 text-[11px] text-quiet">{pool.tokenX?.symbol} {usd(valueOf(pool.reserveX, pool.tokenX?.price))} {fmtPct(pool.shareX)} · {pool.tokenY?.symbol} {usd(valueOf(pool.reserveY, pool.tokenY?.price))} {fmtPct(pool.shareY)}</p>
      </div>
      <div className="mt-3">
        <div className="flex gap-2">
          <button type="button" className={tokenSide === "x" ? "text-foreground" : "text-faint"} onClick={() => setTokenSide("x")}>{pool.tokenX?.symbol ?? "Base"}</button>
          <button type="button" className={tokenSide === "y" ? "text-foreground" : "text-faint"} onClick={() => setTokenSide("y")}>{pool.tokenY?.symbol ?? "Quote"}</button>
        </div>
        <Field label="Age" value={ageText(token?.createdAt ?? null, now)} />
        <Field label="Market cap" value={usd(token?.marketCap ?? null)} />
        <Field label="FDV" value={usd(token?.fdv ?? null)} />
        <Field label="Holders" value={token?.holders == null ? "n/a" : token.holders.toLocaleString()} />
        <Field label="Top 10 H." value={fmtPct(token?.top10Pct ?? null)} />
        <Field label="Dev H." value={fmtPct(token?.devPct ?? null)} />
        <Field label="Freeze auth." value={token?.freeze == null ? "n/a" : token.freeze ? "Yes" : "No"} />
        <Field label="Mint auth." value={token?.mintAuth == null ? "n/a" : token.mintAuth ? "Yes" : "No"} />
        <Field label="Total supply" value={token?.supply == null ? "n/a" : compact(token.supply)} />
        <div className="mt-2 grid grid-cols-4 gap-1">
          <Tile label="5m" value={chg(data?.pool.change5m ?? null) || "n/a"} />
          <Tile label="1h" value={chg(data?.pool.change1h ?? null)} />
          <Tile label="12h" value="n/a" />
          <Tile label="24h" value={chg(pool.priceChangePct)} />
        </div>
      </div>
      <button type="button" className="micro mt-3 text-quiet" onClick={() => setAdvanced((v) => !v)}>{advanced ? "Hide" : "Show"} advanced metrics</button>
      {advanced ? (
        <div className="mt-2 space-y-1">
          <Field label="Pool age" value={ageFrom(data?.pool.createdAt ?? null, now)} />
          <Field label="Volatility" value={fmtPct(pool.volatility)} />
          <Field label="Active TVL" value={`${usd(pool.activeTvl)} ${chg(pool.activeTvlChange)}`} />
          <Field label="Fees/Active TVL" value={`${fmtPct(pool.feesActiveTvl)} ${chg(pool.feesActiveTvlChange)}`} />
          <Field label="Volume/Active TVL" value={`${fmtPct(pool.volumeActiveTvl)} ${chg(pool.volumeActiveTvlChange)}`} />
          <Field label="Total LPs" value={`${num(pool.totalLps)} ${chg(pool.totalLpsChange)}`} />
          <Field label="New LPs" value={`${num(pool.newLps)} ${chg(pool.newLpsChange)}`} />
          <Field label="Positions created" value={`${num(pool.positionsCreated)} ${chg(pool.positionsCreatedChange)}`} />
          <Field label="Open positions" value={num(pool.openPositions)} />
          <Field label="In range positions" value={`${num(pool.inRangePositions)} ${chg(pool.inRangeChange)}`} />
          <Field label="Avg fees/min" value={usd(pool.avgFeePerMin)} />
          <Field label="Avg vol/min" value={usd(pool.avgVolPerMin)} />
          <Field label="Traders" value={`${num(pool.traders)} ${chg(pool.tradersChange)}`} />
          <Field label="Swaps" value={`${num(pool.swaps)} ${chg(pool.swapsChange)}`} />
          <Field label="Net deposits" value={usd(pool.netDeposits)} />
          <div className="mt-1 h-1.5 bg-[#1c1c1c]">
            <div className={pool.netDeposits != null && pool.netDeposits < 0 ? "h-full bg-down" : "h-full bg-up"} style={{ width: pool.netDeposits == null ? "0%" : "100%" }} />
          </div>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
        {(data?.links ?? []).filter((link) => ["Jupiter", "Banana Gun", "Fluxbot", "Trojan", "Maestro", "Birdeye", "GeckoTerminal", "DexScreener", "DEXTools", "GMGN"].includes(link.label)).map((link) => (
          <a key={link.label} href={link.href} target="_blank" rel="noreferrer" className="text-[11px] text-quiet underline decoration-[#a7a79f4d] underline-offset-2">{link.label}</a>
        ))}
      </div>
    </aside>
  );
}

function BinChart({ bins, active, xSymbol, ySymbol }: { bins: MeteoraPool["bins"]; active: number | null; xSymbol: string; ySymbol: string }) {
  const max = Math.max(...bins.map((bin) => bin.x + bin.y), 1);
  if (!bins.length) return <p className="py-4 text-center text-faint">n/a</p>;
  return (
    <div>
      <div className="flex h-16 items-end gap-px">
        {bins.map((bin) => (
          <div key={bin.binId} className="flex h-full flex-1 flex-col justify-end" title={`Bin ${bin.binId} · ${fmtPx(bin.price)}`}>
            <div style={{ height: `${(bin.x / max) * 100}%`, background: "#F5C518" }} />
            <div style={{ height: `${(bin.y / max) * 100}%`, background: "#7ec8e3" }} />
            {bin.binId === active ? <div className="h-0.5 bg-foreground" /> : null}
          </div>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-faint">{xSymbol} / {ySymbol}{active != null ? ` · active bin ${active}` : ""}</p>
    </div>
  );
}

function VolumeBars({ days }: { days: MeteoraPool["volumeDays"] }) {
  const max = Math.max(...days.map((day) => day.volume), 1);
  if (!days.length) return null;
  return (
    <div className="mt-1 flex h-8 items-end gap-0.5">
      {days.slice(-8).map((day) => (
        <div key={day.t} title={new Date(day.t * 1000).toISOString().slice(0, 10)} className="flex-1 bg-brand/70" style={{ height: `${(day.volume / max) * 100}%` }} />
      ))}
    </div>
  );
}

function zoomBins(bins: MeteoraPool["bins"], active: number | null, zoom: number) {
  if (!bins.length || active == null) return bins;
  const span = Math.max(4, Math.round(18 / zoom));
  return bins.filter((bin) => Math.abs(bin.binId - active) <= span);
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-1 flex items-baseline justify-between gap-2">
      <span className="text-faint">{label}</span>
      <span className="nums text-right text-foreground">{value}</span>
    </div>
  );
}
function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-[0.5px] border-[#a7a79f4d] px-1 py-1">
      <p className="micro text-faint">{label}</p>
      <p className="nums text-[11px]">{value}</p>
    </div>
  );
}
function TokenRow({ symbol, mint, amount, share }: { symbol?: string; mint?: string; amount: number | null; share: number | null }) {
  return (
    <p className="mt-1 text-[11px] text-quiet">
      {symbol ?? "—"} {mint ? short(mint) : ""} · {amount == null ? "n/a" : compact(amount)} · {fmtPct(share)}
    </p>
  );
}
function fmtPct(value: number | null) {
  if (value == null) return "n/a";
  if (Math.abs(value) < 1e-8) return "0%";
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return `${value.toFixed(digits)}%`;
}
function fmtPx(value: number) {
  return value >= 1 ? value.toFixed(4) : value.toPrecision(4);
}
function chg(value: number | null) {
  if (value == null) return "";
  const sign = value > 0 ? "+" : "";
  return `(${sign}${value.toFixed(2)}%)`;
}
function num(value: number | null) {
  if (value == null) return "n/a";
  return value >= 1000 ? value.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(Math.round(value));
}
function compact(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(2);
}
function valueOf(amount: number | null, price: number | null | undefined) {
  if (amount == null || price == null) return null;
  return amount * price;
}
function short(value: string) {
  return value.length < 10 ? value : `${value.slice(0, 4)}…${value.slice(-4)}`;
}
function ageText(created: number | null, now: number) {
  return ageFrom(created, now);
}
function ageFrom(created: number | null, now: number) {
  if (!created || now <= 0) return "n/a";
  const ms = created < 1e12 ? created * 1000 : created;
  const days = Math.max(0, (now - ms) / 86_400_000);
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  if (years > 0) return `${years}y ${months}mo`;
  return `${Math.floor(days)}d`;
}
