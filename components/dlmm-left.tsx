"use client";

import { useState, type ReactNode } from "react";
import type { PoolDetail } from "@/lib/detail";
import type { MeteoraPool } from "@/lib/meteora";
import { usd } from "@/lib/format";

export function DlmmLeft({ data, now }: { data: PoolDetail | null; now: number }) {
  const pool = data?.meteora ?? null;
  const [open, setOpen] = useState<Record<string, boolean>>({
    Pool: true, Fees: true, Activity: true, "Liquidity providers": true, Token: true, Safety: true, Links: true,
  });
  const [tokenSide, setTokenSide] = useState<"x" | "y">("x");
  const [zoom, setZoom] = useState(1);
  const token = pool ? (tokenSide === "x" ? pool.tokenX : pool.tokenY) : null;
  const bins = pool ? zoomBins(pool.bins, pool.activeBinId, zoom) : [];
  const row = data?.pool;

  function toggle(name: string) {
    setOpen((current) => ({ ...current, [name]: !current[name] }));
  }

  return (
    <aside className="h-full w-full overflow-y-auto text-[11px] max-lg:max-h-[70vh]">
      <div className="px-2 py-1.5">
        <p className="text-[12px]">{pool?.name ?? (row ? `${row.base.symbol}-${row.quote.symbol}` : "Pool")}</p>
        <p className="text-[10px] text-quiet">Fee: {fmtPct(pool?.baseFeePct ?? row?.feePct ?? null)} • Bin Step: {pool?.binStep ?? "n/a"}</p>
      </div>
      <Group title="Pool" open={open.Pool} onToggle={() => toggle("Pool")}>
        <Field label="Current pool price" value={pool?.price == null ? (row?.priceUsd == null ? "n/a" : `$${row.priceUsd}`) : `${fmtPx(pool.price)} ${pool.tokenY?.symbol ?? ""}/${pool.tokenX?.symbol ?? ""}`} />
        <Field label="Pool age" value={ageFrom(row?.createdAt ?? null, now)} />
        <Field label="Total value locked" value={usd(pool?.tvl ?? row?.liquidityUsd ?? null)} title={full(pool?.tvl ?? row?.liquidityUsd ?? null)} />
        {pool ? <TokenLine symbol={pool.tokenX?.symbol} mint={pool.tokenX?.address} amount={pool.reserveX} share={pool.shareX} /> : null}
        {pool ? <TokenLine symbol={pool.tokenY?.symbol} mint={pool.tokenY?.address} amount={pool.reserveY} share={pool.shareY} /> : null}
        <div className="px-3 pt-2">
          <div className="mb-2 flex h-6 items-center justify-between">
            <span className="micro text-faint">Liquidity distribution</span>
            <span className="flex gap-1">
              <button type="button" className="h-6 w-6 border-[0.5px] border-[#a7a79f4d] hover:border-primary" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Zoom in">+</button>
              <button type="button" className="h-6 w-6 border-[0.5px] border-[#a7a79f4d] hover:border-primary" onClick={() => setZoom((z) => Math.max(0.5, z - 0.5))} aria-label="Zoom out">−</button>
            </span>
          </div>
          {pool ? <BinChart bins={bins} active={pool.activeBinId} xSymbol={pool.tokenX?.symbol ?? "X"} ySymbol={pool.tokenY?.symbol ?? "Y"} /> : <p className="py-4 text-center text-faint">n/a</p>}
        </div>
        <div className="px-3 pt-3">
          <p className="micro text-faint">TVL distribution</p>
          <div className="mt-2 flex h-2 bg-[#1c1c1c]">
            <div style={{ width: `${pool?.shareX ?? 0}%`, background: "#F5C518" }} />
            <div style={{ width: `${pool?.shareY ?? 0}%`, background: "#7ec8e3" }} />
          </div>
          <p className="mt-2 text-[11px] text-quiet">{pool ? `${pool.tokenX?.symbol} ${usd(valueOf(pool.reserveX, pool.tokenX?.price))} ${fmtPct(pool.shareX)} · ${pool.tokenY?.symbol} ${usd(valueOf(pool.reserveY, pool.tokenY?.price))} ${fmtPct(pool.shareY)}` : "n/a"}</p>
        </div>
      </Group>
      <Group title="Fees" open={open.Fees} onToggle={() => toggle("Fees")}>
        <Field label="24h fees" value={pool ? `${usd(pool.fees24h)} ${chg(pool.fees24hChange)}` : "n/a"} title={full(pool?.fees24h ?? null)} />
        <Field label="24h fees/TVL" value={pool ? `${fmtPct(pool.feesTvl)} ${chg(pool.feesTvlChange)}` : "n/a"} />
        <Field label="Bin step" value={pool?.binStep == null ? "n/a" : String(pool.binStep)} />
        <Field label="Base fee" value={fmtPct(pool?.baseFeePct ?? null)} />
        <Field label="Dynamic fee" value={fmtPct(pool?.dynamicFeePct ?? null)} title={pool?.dynamicFeePct == null ? "n/a" : `${pool.dynamicFeePct}%`} />
        <Field label="Total trading fee" value={fmtPct(pool?.totalFeePct ?? null)} />
        <Field label="Max fee" value={fmtPct(pool?.maxFeePct ?? null)} />
        <Field label="Protocol fee" value={fmtPct(pool?.protocolFeePct ?? null)} title={pool?.protocolFeePct == null ? "n/a" : `${pool.protocolFeePct}%`} />
        <Field label="Fee collection" value={pool?.feeMode === "both" ? "Base + Quote" : pool?.feeMode || "n/a"} />
        <Field label="Limit order bonus" value="n/a" />
      </Group>
      <Group title="Activity" open={open.Activity} onToggle={() => toggle("Activity")}>
        <Field label="Volume" value={usd(pool?.volume24h ?? row?.volume24h ?? null)} title={full(pool?.volume24h ?? row?.volume24h ?? null)} />
        {pool ? <div className="px-3 pb-2"><VolumeBars days={pool.volumeDays} /></div> : null}
        <Field label="Swaps" value={count(pool?.swaps ?? null, pool?.swapsChange ?? null)} />
        <Field label="Traders" value={count(pool?.traders ?? null, pool?.tradersChange ?? null)} />
        <Field label="Avg vol/min" value={usd(pool?.avgVolPerMin ?? null)} />
        <Field label="Avg fees/min" value={usd(pool?.avgFeePerMin ?? null)} />
        <Field label="Volatility" value={fmtPct(pool?.volatility ?? null)} />
      </Group>
      <Group title="Liquidity providers" open={open["Liquidity providers"]} onToggle={() => toggle("Liquidity providers")}>
        <Field label="Active TVL" value={pool ? `${usd(pool.activeTvl)} ${chg(pool.activeTvlChange)}` : "n/a"} title={full(pool?.activeTvl ?? null)} />
        <Field label="Fees/Active TVL" value={pool ? `${fmtPct(pool.feesActiveTvl)} ${chg(pool.feesActiveTvlChange)}` : "n/a"} />
        <Field label="Volume/Active TVL" value={pool ? `${fmtPct(pool.volumeActiveTvl)} ${chg(pool.volumeActiveTvlChange)}` : "n/a"} />
        <Field label="Total LPs" value={count(pool?.totalLps ?? null, pool?.totalLpsChange ?? null)} />
        <Field label="New LPs" value={count(pool?.newLps ?? null, pool?.newLpsChange ?? null)} />
        <Field label="Positions created" value={count(pool?.positionsCreated ?? null, pool?.positionsCreatedChange ?? null)} />
        <Field label="Open positions" value={count(pool?.openPositions ?? null, null)} />
        <Field label="In range positions" value={count(pool?.inRangePositions ?? null, pool?.inRangeChange ?? null)} />
        <Field label="Net deposits" value={usd(pool?.netDeposits ?? null)} title={full(pool?.netDeposits ?? null)} />
        <div className="px-3 pb-2">
          <div className="h-1.5 bg-[#1c1c1c]"><div className={pool?.netDeposits != null && pool.netDeposits < 0 ? "h-full bg-down" : "h-full bg-up"} style={{ width: pool?.netDeposits == null ? "0%" : "100%" }} /></div>
        </div>
      </Group>
      <Group title="Token" open={open.Token} onToggle={() => toggle("Token")}>
        {pool ? (
          <div className="flex h-8 items-center gap-2 px-3">
            <button type="button" className={tokenSide === "x" ? "text-foreground" : "text-faint"} onClick={() => setTokenSide("x")}>{pool.tokenX?.symbol ?? "Base"}</button>
            <button type="button" className={tokenSide === "y" ? "text-foreground" : "text-faint"} onClick={() => setTokenSide("y")}>{pool.tokenY?.symbol ?? "Quote"}</button>
          </div>
        ) : null}
        <Field label="Age" value={ageFrom(token?.createdAt ?? null, now)} />
        <Field label="Market cap" value={usd(token?.marketCap ?? row?.marketCapUsd ?? null)} title={full(token?.marketCap ?? row?.marketCapUsd ?? null)} />
        <Field label="FDV" value={usd(token?.fdv ?? null)} title={full(token?.fdv ?? null)} />
        <Field label="Total supply" value={token?.supply == null ? "n/a" : compact(token.supply)} title={token?.supply == null ? "n/a" : token.supply.toLocaleString()} />
        <div className="grid grid-cols-4 gap-2 px-3 py-2">
          <Tile label="5m" value={chg(row?.change5m ?? null) || "n/a"} />
          <Tile label="1h" value={chg(row?.change1h ?? null) || "n/a"} />
          <Tile label="12h" value="n/a" />
          <Tile label="24h" value={chg(pool?.priceChangePct ?? row?.change24h ?? null) || "n/a"} />
        </div>
      </Group>
      <Group title="Safety" open={open.Safety} onToggle={() => toggle("Safety")}>
        <Field label="Holders" value={token?.holders == null ? (row?.holderCount == null ? "n/a" : row.holderCount.toLocaleString()) : token.holders.toLocaleString()} />
        <Field label="Top 10" value={fmtPct(token?.top10Pct ?? data?.top10Pct ?? null)} />
        <Field label="Dev" value={fmtPct(token?.devPct ?? data?.devPct ?? null)} />
        <Field label="Freeze auth" value={token?.freeze == null ? auth(row?.freezeAuth) : token.freeze ? "Yes" : "No"} />
        <Field label="Mint auth" value={token?.mintAuth == null ? auth(row?.mintAuth) : token.mintAuth ? "Yes" : "No"} />
        <Field label="RugCheck" value={row?.rugScore == null ? "n/a" : String(Math.round(row.rugScore))} />
        <Field label="LP lock" value={fmtPct(data?.lpLockedPct ?? null)} />
      </Group>
      <Group title="Links" open={open.Links} onToggle={() => toggle("Links")}>
        <div className="flex flex-wrap gap-x-3 gap-y-2 px-3 py-2">
          {(data?.links ?? []).filter((link) => ["Jupiter", "Banana Gun", "Fluxbot", "Trojan", "Maestro", "Birdeye", "GeckoTerminal", "DexScreener", "DEXTools", "GMGN"].includes(link.label)).map((link) => (
            <a key={link.label} href={link.href} target="_blank" rel="noreferrer" className="text-[11px] text-quiet underline decoration-[#a7a79f4d] underline-offset-2 hover:text-foreground">{link.label}</a>
          ))}
        </div>
      </Group>
    </aside>
  );
}

function Group({ title, open, onToggle, children }: { title: string; open?: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="border-t-[0.5px] border-[#a7a79f4d]">
      <button type="button" onClick={onToggle} className="flex h-[18px] w-full items-center px-2 text-left hover:bg-[#161616]">
        <span className="micro">{title}</span>
        <span className="ml-auto text-[10px] text-faint">{open ? "–" : "+"}</span>
      </button>
      {open ? <div className="pb-1">{children}</div> : null}
    </section>
  );
}

function Field({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex h-[18px] items-center justify-between gap-2 px-2" title={title ?? value}>
      <span className="micro truncate text-faint">{label}</span>
      <span className="nums truncate text-right text-[11px]">{value}</span>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="border-[0.5px] border-[#a7a79f4d] px-2 py-2"><p className="micro text-faint">{label}</p><p className="nums mt-1 text-[11px]">{value}</p></div>;
}

function TokenLine({ symbol, mint, amount, share }: { symbol?: string; mint?: string; amount: number | null; share: number | null }) {
  const text = `${symbol ?? "—"} ${mint ? short(mint) : ""} · ${amount == null ? "n/a" : compact(amount)} · ${fmtPct(share)}`;
  return <p className="truncate px-2 text-[10px] leading-[18px] text-quiet" title={text}>{text}</p>;
}

function BinChart({ bins, active, xSymbol, ySymbol }: { bins: MeteoraPool["bins"]; active: number | null; xSymbol: string; ySymbol: string }) {
  const max = Math.max(...bins.map((bin) => bin.x + bin.y), 1);
  if (!bins.length) return <p className="py-4 text-center text-faint">n/a</p>;
  return (
    <div>
      <div className="flex h-16 items-end gap-px">
        {bins.map((bin, index) => (
          <div key={`${bin.binId}-${index}`} className="flex h-full flex-1 flex-col justify-end" title={`Bin ${bin.binId} · ${fmtPx(bin.price)}`}>
            <div style={{ height: `${(bin.x / max) * 100}%`, background: "#F5C518" }} />
            <div style={{ height: `${(bin.y / max) * 100}%`, background: "#7ec8e3" }} />
            {bin.binId === active ? <div className="h-0.5 bg-foreground" /> : null}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-faint">{xSymbol} / {ySymbol}{active != null ? ` · active bin ${active}` : ""}</p>
    </div>
  );
}

function VolumeBars({ days }: { days: MeteoraPool["volumeDays"] }) {
  const max = Math.max(...days.map((day) => day.volume), 1);
  if (!days.length) return null;
  return (
    <div className="flex h-8 items-end gap-1">
      {days.slice(-8).map((day, index) => <div key={`${day.t}-${index}`} title={`${new Date(day.t * 1000).toISOString().slice(0, 10)} · ${full(day.volume)}`} className="flex-1 bg-brand/70" style={{ height: `${(day.volume / max) * 100}%` }} />)}
    </div>
  );
}

function zoomBins(bins: MeteoraPool["bins"], active: number | null, zoom: number) {
  if (!bins.length || active == null) return bins;
  return bins.filter((bin) => Math.abs(bin.binId - active) <= Math.max(4, Math.round(18 / zoom)));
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
  return `(${value > 0 ? "+" : ""}${value.toFixed(2)}%)`;
}
function count(value: number | null, change: number | null) {
  if (value == null) return "n/a";
  const text = value >= 1000 ? value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Math.round(value));
  return `${text} ${chg(change)}`.trim();
}
function compact(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(2);
}
function full(value: number | null) {
  if (value == null) return "n/a";
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
function valueOf(amount: number | null, price: number | null | undefined) {
  if (amount == null || price == null) return null;
  return amount * price;
}
function short(value: string) {
  return value.length < 10 ? value : `${value.slice(0, 4)}…${value.slice(-4)}`;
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
function auth(value: string | undefined) {
  if (!value || value === "unknown" || value === "na") return "n/a";
  return value === "active" ? "Yes" : "No";
}
