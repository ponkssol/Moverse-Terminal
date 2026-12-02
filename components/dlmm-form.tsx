"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { PoolDetail } from "@/lib/detail";
import { binPrice, fillBase, fillQuote, positionCost, weightsFor, type Strategy } from "@/lib/dlmm-math";
import { usd } from "@/lib/format";

type Settings = {
  broadcast: "priority" | "jito" | "mixed";
  priority: "fast" | "turbo" | "ultra";
  feeMode: "max" | "exact";
  maxCap: string;
  liqSlippage: string;
  swapSlippage: string;
  impact: string;
  zap: "SOL" | "USDC";
};

const DEFAULTS: Settings = {
  broadcast: "mixed",
  priority: "ultra",
  feeMode: "max",
  maxCap: "0.008",
  liqSlippage: "dynamic",
  swapSlippage: "0.5",
  impact: "2",
  zap: "SOL",
};

export function DlmmForm({
  data,
  onRange,
}: {
  data: PoolDetail | null;
  onRange: (range: { min: number; max: number } | null) => void;
}) {
  const pool = data?.meteora ?? null;
  const [tab, setTab] = useState<"position" | "limit" | "swap">("position");
  const [settingsTab, setSettingsTab] = useState<"tx" | "dlmm">("tx");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [auto, setAuto] = useState(true);
  const [strategy, setStrategy] = useState<Strategy>("curve");
  const [amountX, setAmountX] = useState("");
  const [amountY, setAmountY] = useState("");
  const [below, setBelow] = useState(34);
  const [above, setAbove] = useState(34);
  const [invert, setInvert] = useState(false);
  const [limitMode, setLimitMode] = useState<"single" | "range">("single");
  const [limitBins, setLimitBins] = useState(10);
  const [limitAmount, setLimitAmount] = useState("");
  const [swapAmount, setSwapAmount] = useState("1");

  useEffect(() => {
    const saved = window.localStorage.getItem("moverse.dlmm-settings");
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as Partial<Settings>;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings({ ...DEFAULTS, ...parsed });
    } catch { /* keep defaults */ }
  }, []);

  const activeId = pool?.activeBinId ?? null;
  const step = pool?.binStep ?? null;
  const price = pool?.price ?? null;
  const bins = below + above + 1;
  const span = useMemo(() => {
    if (activeId == null || step == null) return null;
    const minBinId = activeId - below;
    const maxBinId = activeId + above;
    return { minBinId, maxBinId, min: binPrice(minBinId, step), max: binPrice(maxBinId, step) };
  }, [activeId, step, below, above]);

  useEffect(() => {
    onRange(span ? { min: span.min, max: span.max } : null);
  }, [span, onRange]);

  const activeBin = pool?.bins.find((bin) => bin.binId === activeId);
  const href = data?.links.find((link) => link.label === "Meteora" || link.label === "Raydium" || link.label === "DexScreener")?.href;
  const xSym = pool?.tokenX?.symbol ?? data?.pool.base.symbol ?? "Base";
  const ySym = pool?.tokenY?.symbol ?? data?.pool.quote.symbol ?? "Quote";
  const cost = positionCost(bins);
  const weights = span && activeId != null ? weightsFor(strategy, span.minBinId, span.maxBinId, activeId) : [];
  const shown = invert && span ? { min: 1 / span.max, max: 1 / span.min } : span;
  const shownPrice = price == null ? null : invert ? 1 / price : price;

  function writeSettings(next: Settings) {
    setSettings(next);
    window.localStorage.setItem("moverse.dlmm-settings", JSON.stringify(next));
  }

  function otherSide(raw: string, from: "x" | "y") {
    if (!auto || !span || activeId == null || step == null) return;
    const amount = Number(raw);
    if (!Number.isFinite(amount)) return;
    const shared = {
      strategy,
      activeId,
      binStep: step,
      minBinId: span.minBinId,
      maxBinId: span.maxBinId,
      activeBase: activeBin?.x ?? 0,
      activeQuote: activeBin?.y ?? 0,
    };
    if (from === "x") setAmountY(amount > 0 ? fillQuote({ ...shared, amountBase: amount }).toFixed(6) : "");
    else setAmountX(amount > 0 ? fillBase({ ...shared, amountQuote: amount }).toFixed(6) : "");
  }

  const limitPrice = activeId != null && step != null ? binPrice(activeId + limitBins, step) : null;
  const quote = data?.jupiter;

  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-l-[0.5px] border-[#a7a79f4d] bg-[#101010] max-lg:w-full">
      <div className="flex h-9 items-center border-b-[0.5px] border-[#a7a79f4d]">
        {(["position", "limit", "swap"] as const).map((item) => (
          <button key={item} type="button" className={`h-full px-3 text-[12px] ${tab === item ? "text-foreground" : "text-faint"}`} onClick={() => setTab(item)}>
            {item === "position" ? "Create Position" : item === "limit" ? "Limit Order" : "Swap"}
          </button>
        ))}
        <button type="button" className="ml-auto px-3 text-[14px] text-quiet" onClick={() => setSettingsOpen(true)} aria-label="Global settings">⚙</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 text-[12px]">
        {tab === "position" ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[13px]">Amount</span>
              <button type="button" className={auto ? "text-foreground" : "text-faint"} onClick={() => setAuto((value) => !value)} aria-pressed={auto}>
                Auto-Fill {auto ? "ON" : "OFF"}
              </button>
            </div>
            <Amount label={xSym} value={amountX} usdValue={price != null && Number(amountX) ? Number(amountX) * price : null} onChange={(value) => { setAmountX(value); otherSide(value, "x"); }} />
            <Amount label={ySym} value={amountY} usdValue={Number(amountY) || null} onChange={(value) => { setAmountY(value); otherSide(value, "y"); }} />
            <p className="mt-3 text-[13px]">Strategy</p>
            <div className="mt-1 grid grid-cols-3 border-[0.5px] border-[#a7a79f4d]">
              {(["spot", "curve", "bidask"] as const).map((item) => (
                <button key={item} type="button" className={`flex h-10 flex-col items-center justify-center gap-0.5 ${strategy === item ? "bg-primary text-primary-foreground" : "text-quiet"}`} onClick={() => { setStrategy(item); if (amountX && span && activeId != null && step != null) setAmountY(Number(amountX) > 0 ? fillQuote({ strategy: item, activeId, binStep: step, minBinId: span.minBinId, maxBinId: span.maxBinId, amountBase: Number(amountX), activeBase: activeBin?.x ?? 0, activeQuote: activeBin?.y ?? 0 }).toFixed(6) : ""); }}>
                  <Shape kind={item} />
                  <span>{item === "spot" ? "Spot" : item === "curve" ? "Curve" : "Bid Ask"}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-[13px]">Price Range</span>
              <button type="button" className="text-quiet" onClick={() => setInvert((value) => !value)}>{invert ? `${xSym}/${ySym}` : `${ySym}/${xSym}`}</button>
            </div>
            {Number(amountX) > 0 || Number(amountY) > 0 ? (
              <WeightChart weights={weights} activeId={activeId} />
            ) : (
              <p className="mt-2 border-[0.5px] border-[#a7a79f4d] px-2 py-4 text-center text-faint">No Liquidity Selected<br />Enter an amount and select a price range</p>
            )}
            <Stepper label="Min Price" price={shown?.min ?? null} current={shownPrice} onMinus={() => setBelow((n) => n + 1)} onPlus={() => setBelow((n) => Math.max(0, n - 1))} />
            <Stepper label="Max Price" price={shown?.max ?? null} current={shownPrice} onMinus={() => setAbove((n) => Math.max(0, n - 1))} onPlus={() => setAbove((n) => n + 1)} />
            <p className="mt-2">Total Bins: <span className="nums">{bins}</span></p>
            <p className="mt-2 text-quiet">Cost required to create {cost.positions} position: {cost.total == null ? "n/a" : `${cost.total.toFixed(5)} SOL`}</p>
            <p className="text-quiet">Refunded upon closing positions: {cost.refundable.toFixed(5)} SOL</p>
            <button type="button" className="mt-1 text-quiet underline" onClick={() => setDetails(true)}>View Details</button>
          </>
        ) : null}
        {tab === "limit" ? (
          <>
            <p className="text-[13px]">Allocate</p>
            <Amount label={xSym} value={limitAmount} usdValue={price != null && Number(limitAmount) ? Number(limitAmount) * price : null} onChange={setLimitAmount} />
            <p className="mt-2 text-[13px]">To Buy</p>
            <p className="text-quiet">{ySym}</p>
            <div className="mt-2 grid grid-cols-2 border-[0.5px] border-[#a7a79f4d]">
              <button type="button" className={limitMode === "single" ? "h-8 bg-primary text-primary-foreground" : "h-8 text-quiet"} onClick={() => setLimitMode("single")}>Single Price</button>
              <button type="button" className={limitMode === "range" ? "h-8 bg-primary text-primary-foreground" : "h-8 text-quiet"} onClick={() => setLimitMode("range")}>Price Range</button>
            </div>
            <p className="mt-3">Limit Order Price</p>
            <Stepper label={invert ? `${xSym}/${ySym}` : `${ySym}/${xSym}`} price={limitPrice == null ? null : invert ? 1 / limitPrice : limitPrice} current={shownPrice} onMinus={() => setLimitBins((n) => n - 1)} onPlus={() => setLimitBins((n) => n + 1)} />
            <p className="mt-1 text-quiet">Market Price: {price == null ? "n/a" : `${fmt(price)} ${ySym}/${xSym}`}</p>
            <p className="mt-3 text-faint">{Number(limitAmount) > 0 ? `${xSym} distribution across the limit bin` : "No Allocation Selected. Enter an allocation amount."}</p>
            <p className="mt-3">Expiry <span className="float-right text-quiet">Never</span></p>
            <p>Refundable Cost <span className="float-right text-quiet">—</span></p>
          </>
        ) : null}
        {tab === "swap" ? (
          <>
            <div className="border-[0.5px] border-[#7ec8e3] bg-[#7ec8e3]/10 p-2 text-[11px] text-quiet">
              {quote?.price != null ? (
                <p>Current Price on Jupiter: 1 {xSym} = {quote.price.toFixed(6)} {ySym}. This swap uses a single liquidity pool. For potentially better prices across multiple pools, check Jupiter.</p>
              ) : (
                <p>Jupiter quote n/a for this pair.</p>
              )}
            </div>
            <Amount label={xSym} value={swapAmount} usdValue={price != null && Number(swapAmount) ? Number(swapAmount) * price : null} onChange={setSwapAmount} />
            <p className="mt-2 text-quiet">To {ySym}: {quote?.price != null ? (Number(swapAmount || 0) * quote.price).toFixed(6) : "n/a"}</p>
            <p className="mt-1 text-[11px] text-faint">Scaled from the 1-token Jupiter quote. Slippage {settings.swapSlippage}%.</p>
          </>
        ) : null}
      </div>
      <div className="border-t-[0.5px] border-[#a7a79f4d] p-3">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="flex h-9 items-center justify-center bg-primary text-[13px] font-medium text-primary-foreground">
            Open on Meteora
          </a>
        ) : (
          <p className="text-center text-[12px] text-faint">No pool link</p>
        )}
      </div>
      {details ? (
        <Modal title="Cost Details" onClose={() => setDetails(false)}>
          <Row label={`Positions needed for ${bins} bins`} value={`${cost.positions} positions`} />
          <Row label="Position rent" value={`${cost.rent.toFixed(2)} SOL  Refundable`} />
          <Row label="Position extension rent" value={`${(cost.extension ?? 0).toFixed(2)} SOL  Refundable`} />
          <p className="micro mt-3 text-faint">Transaction Fee</p>
          <Row label="Number of transaction" value={String(cost.positions)} />
          <Row label="Max Transaction Fee" value={`${cost.positions} × 0.00005 SOL = ${cost.tx.toFixed(5)} SOL`} />
          <div className="mt-3 flex justify-between border-t-[0.5px] border-[#a7a79f4d] pt-2">
            <span>Total SOL needed to create {cost.positions} positions</span>
            <span className="nums text-brand">{cost.total == null ? "n/a" : `${cost.total.toFixed(5)} SOL`}</span>
          </div>
        </Modal>
      ) : null}
      {settingsOpen ? (
        <Modal title="Global Settings" onClose={() => setSettingsOpen(false)}>
          <div className="mb-3 flex gap-3">
            <button type="button" className={settingsTab === "tx" ? "text-foreground" : "text-faint"} onClick={() => setSettingsTab("tx")}>Transaction</button>
            <button type="button" className={settingsTab === "dlmm" ? "text-foreground" : "text-faint"} onClick={() => setSettingsTab("dlmm")}>DLMM</button>
          </div>
          {settingsTab === "tx" ? (
            <div className="space-y-2">
              <Choice label="Broadcasting" value={settings.broadcast} options={["priority", "jito", "mixed"]} onChange={(broadcast) => writeSettings({ ...settings, broadcast: broadcast as Settings["broadcast"] })} />
              <Choice label="Priority Level" value={settings.priority} options={["fast", "turbo", "ultra"]} onChange={(priority) => writeSettings({ ...settings, priority: priority as Settings["priority"] })} />
              <Choice label="Fee Mode" value={settings.feeMode} options={["max", "exact"]} onChange={(feeMode) => writeSettings({ ...settings, feeMode: feeMode as Settings["feeMode"] })} />
              <label className="flex items-center justify-between">Set Max Cap
                <input value={settings.maxCap} onChange={(event) => writeSettings({ ...settings, maxCap: event.target.value })} className="h-7 w-24 border-[0.5px] border-[#a7a79f4d] bg-transparent px-2 text-right outline-none" />
              </label>
              <p className="text-[11px] text-faint">Max cap is the most you will pay in priority fee. Mixed broadcasting tries a priority fee, then Jito.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <Choice label="Liquidity Slippage" value={settings.liqSlippage} options={["0.1", "0.5", "1", "custom", "dynamic"]} onChange={(liqSlippage) => writeSettings({ ...settings, liqSlippage })} />
              <Choice label="Swap Slippage" value={settings.swapSlippage} options={["0.1", "0.5", "1", "custom"]} onChange={(swapSlippage) => writeSettings({ ...settings, swapSlippage })} />
              <label className="flex items-center justify-between">Swap Price Impact %
                <input value={settings.impact} onChange={(event) => writeSettings({ ...settings, impact: event.target.value })} className="h-7 w-20 border-[0.5px] border-[#a7a79f4d] bg-transparent px-2 text-right outline-none" />
              </label>
              <Choice label="Token To Zap In" value={settings.zap} options={["SOL", "USDC"]} onChange={(zap) => writeSettings({ ...settings, zap: zap as Settings["zap"] })} />
            </div>
          )}
        </Modal>
      ) : null}
    </aside>
  );
}

function Amount({ label, value, usdValue, onChange }: { label: string; value: string; usdValue: number | null; onChange: (value: string) => void }) {
  return (
    <div className="mt-2 border-[0.5px] border-[#a7a79f4d] p-2">
      <div className="flex justify-between text-[11px] text-faint"><span>{label}</span><span>0</span></div>
      <input value={value} onChange={(event) => onChange(event.target.value)} inputMode="decimal" placeholder="0.00" className="mt-1 w-full bg-transparent text-[16px] outline-none" />
      <div className="flex items-center justify-between text-[11px] text-quiet">
        <span>{usdValue == null ? "$0.00" : usd(usdValue)}</span>
        <span className="flex gap-2">
          <button type="button" onClick={() => onChange("0")}>25%</button>
          <button type="button" onClick={() => onChange("0")}>50%</button>
        </span>
      </div>
    </div>
  );
}
function Stepper({ label, price, current, onMinus, onPlus }: { label: string; price: number | null; current: number | null; onMinus: () => void; onPlus: () => void }) {
  const pct = price != null && current ? ((price / current - 1) * 100) : null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <div>
        <p className="text-faint">{label}</p>
        <p className="nums">{price == null ? "n/a" : fmt(price)} <span className="text-quiet">{pct == null ? "" : `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`}</span></p>
      </div>
      <span className="flex">
        <button type="button" className="h-7 w-7 border-[0.5px] border-[#a7a79f4d]" onClick={onMinus} aria-label={`Decrease ${label}`}>−</button>
        <button type="button" className="h-7 w-7 border-[0.5px] border-[#a7a79f4d]" onClick={onPlus} aria-label={`Increase ${label}`}>+</button>
      </span>
    </div>
  );
}
function WeightChart({ weights, activeId }: { weights: { binId: number; weight: number }[]; activeId: number | null }) {
  const max = Math.max(...weights.map((row) => row.weight), 1);
  const step = Math.max(1, Math.ceil(weights.length / 48));
  const shown = weights.filter((_, index) => index % step === 0);
  return (
    <div className="mt-2 flex h-16 items-end gap-px">
      {shown.map((row) => (
        <div key={row.binId} className={`flex-1 ${row.binId === activeId ? "bg-foreground" : row.binId < (activeId ?? 0) ? "bg-[#7ec8e3]" : "bg-brand"}`} style={{ height: `${(row.weight / max) * 100}%` }} title={`Bin ${row.binId}`} />
      ))}
    </div>
  );
}
function Shape({ kind }: { kind: Strategy }) {
  const d = kind === "spot" ? "M2 10 H14" : kind === "curve" ? "M2 12 Q8 2 14 12" : "M2 4 L8 12 L14 4";
  return (
    <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
function Choice({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <div>
      <p className="text-faint">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {options.map((option) => (
          <button key={option} type="button" className={`h-7 px-2 ${value === option ? "bg-primary text-primary-foreground" : "border-[0.5px] border-[#a7a79f4d] text-quiet"}`} onClick={() => onChange(option)}>{option}</button>
        ))}
      </div>
    </div>
  );
}
function Row({ label, value }: { label: string; value: string }) {
  return <div className="mt-1 flex justify-between gap-3"><span className="text-faint">{label}</span><span className="nums text-right">{value}</span></div>;
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div className="w-full max-w-sm border-[0.5px] border-[#a7a79f4d] bg-[#161616] p-4">
        <div className="mb-3 flex items-center justify-between"><p className="text-[14px]">{title}</p><button type="button" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}
function fmt(value: number) {
  return value >= 1 ? value.toFixed(4) : value.toPrecision(4);
}
