"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { PoolDetail } from "@/lib/detail";
import { binPrice, binsForPercent, fillBase, fillQuote, positionCost, weightsFor, type Strategy, type Weight } from "@/lib/dlmm-math";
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
  const weights: Weight[] = span && activeId != null ? weightsFor(strategy, span.minBinId, span.maxBinId, activeId) : [];
  const shownPrice = price == null ? null : invert ? 1 / price : price;

  function writeSettings(next: Settings) {
    setSettings(next);
    window.localStorage.setItem("moverse.dlmm-settings", JSON.stringify(next));
  }

  function otherSide(raw: string, from: "x" | "y", next: Strategy = strategy) {
    if (!auto || !span || activeId == null || step == null) return;
    const amount = Number(raw);
    if (!Number.isFinite(amount)) return;
    const shared = {
      strategy: next,
      activeId,
      binStep: step,
      minBinId: span.minBinId,
      maxBinId: span.maxBinId,
      activeBase: activeBin?.x ?? 0,
      activeQuote: activeBin?.y ?? 0,
      weights: weightsFor(next, span.minBinId, span.maxBinId, activeId),
    };
    if (from === "x") setAmountY(amount > 0 ? fillQuote({ ...shared, amountBase: amount }).toFixed(6) : "");
    else setAmountX(amount > 0 ? fillBase({ ...shared, amountQuote: amount }).toFixed(6) : "");
  }

  const limitPrice = activeId != null && step != null ? binPrice(activeId + limitBins, step) : null;
  const quote = data?.jupiter;

  return (
    <aside className="flex h-full w-full flex-col bg-[#101010]">
      <div className="flex h-7 items-center border-b-[0.5px] border-[#a7a79f4d]">
        {(["position", "limit", "swap"] as const).map((item) => (
          <button key={item} type="button" className={`h-full px-2 text-[11px] ${tab === item ? "text-foreground" : "text-faint"}`} onClick={() => setTab(item)}>
            {item === "position" ? "Create Position" : item === "limit" ? "Limit Order" : "Swap"}
          </button>
        ))}
        <button type="button" className="ml-auto px-2 text-[12px] text-quiet" onClick={() => setSettingsOpen(true)} aria-label="Global settings">⚙</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 text-[11px]">
        {tab === "position" ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[12px]">Amount</span>
              <button type="button" className={auto ? "text-foreground" : "text-faint"} onClick={() => setAuto((value) => !value)} aria-pressed={auto}>
                Auto-Fill {auto ? "ON" : "OFF"}
              </button>
            </div>
            <Amount label={xSym} value={amountX} usdValue={price != null && Number(amountX) ? Number(amountX) * price : null} onChange={(value) => { setAmountX(value); otherSide(value, "x"); }} />
            <Amount label={ySym} value={amountY} usdValue={Number(amountY) || null} onChange={(value) => { setAmountY(value); otherSide(value, "y"); }} />
            <div className="mt-4 flex h-8 items-center">
              <span>Strategy</span>
            </div>
            <div className="grid grid-cols-4 border-[0.5px] border-[#a7a79f4d]">
              {(["spot", "curve", "bidask"] as const).map((item) => (
                <button key={item} type="button" className={`flex h-[40px] flex-col items-center justify-center gap-0.5 border-r-[0.5px] border-[#a7a79f4d] hover:bg-[#161616] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#F5C518] ${strategy === item ? "bg-[#1c1c1c] text-foreground shadow-[inset_0_-2px_0_#F5C518]" : "text-quiet"}`} onClick={() => { setStrategy(item); otherSide(amountX, "x", item); }}>
                  <StrategyGlyph kind={item} />
                  <span>{item === "spot" ? "Spot" : item === "curve" ? "Curve" : "Bid Ask"}</span>
                </button>
              ))}
              <button type="button" disabled title="Coming soon" className="flex h-[40px] cursor-not-allowed flex-col items-center justify-center gap-0.5 text-faint">
                <span className="bg-primary px-1 text-[9px] font-medium tracking-[0.4px] text-primary-foreground">SOON</span>
                <span>DLMM Pro</span>
              </button>
            </div>
            <PriceRange
              below={below}
              above={above}
              setBelow={setBelow}
              setAbove={setAbove}
              activeId={activeId}
              step={step}
              price={price}
              bins={pool?.bins ?? []}
              weights={weights}
              invert={invert}
              onInvert={() => setInvert((value) => !value)}
              pairLabel={invert ? `${xSym}/${ySym}` : `${ySym}/${xSym}`}
              onReset={() => { setBelow(34); setAbove(34); setStrategy("curve"); }}
            />
            <div className="mt-3 flex h-8 items-center justify-between border-t-[0.5px] border-[#a7a79f4d] pt-3">
              <span className="text-faint">Total bins</span>
              <span className="nums">{bins}</span>
            </div>
            <p className="mt-3 text-quiet">Cost required to create {cost.positions} position: {cost.total == null ? "n/a" : `${cost.total.toFixed(5)} SOL`}</p>
            <p className="text-quiet">Refunded upon closing positions: {cost.refundable.toFixed(5)} SOL</p>
            <button type="button" className="mt-2 text-quiet underline decoration-[#a7a79f4d] underline-offset-2" onClick={() => setDetails(true)}>View Details</button>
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
          <a href={href} target="_blank" rel="noreferrer" className="flex h-7 items-center justify-center bg-primary text-[12px] font-medium text-primary-foreground">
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
    <div className="mt-1.5 border-[0.5px] border-[#a7a79f4d] px-2 py-1">
      <div className="flex justify-between text-[10px] text-faint"><span>{label}</span><span>0</span></div>
      <input value={value} onChange={(event) => onChange(event.target.value)} inputMode="decimal" placeholder="0.00" className="h-[18px] w-full bg-transparent text-[12px] leading-none outline-none" />
      <div className="flex items-center justify-between text-[10px] text-quiet">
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
function StrategyGlyph({ kind }: { kind: Strategy }) {
  const bars = kind === "spot"
    ? [8, 8, 8, 8, 8, 8, 8]
    : kind === "curve"
      ? [3, 6, 10, 14, 10, 6, 3]
      : [14, 10, 6, 3, 6, 10, 14];
  return (
    <svg width="32" height="24" viewBox="0 0 32 24" aria-hidden="true">
      {bars.map((height, index) => (
        <rect key={index} x={1 + index * 4.4} y={21 - height} width="3.2" height={height} fill={index < 3 ? "#7ec8e3" : "#F5C518"} />
      ))}
      <rect x="15.2" y="2" width="1.4" height="20" fill="#F5C518" />
    </svg>
  );
}

function PriceRange({
  below, above, setBelow, setAbove, activeId, step, price, bins, weights, invert, onInvert, pairLabel, onReset,
}: {
  below: number;
  above: number;
  setBelow: (value: number | ((n: number) => number)) => void;
  setAbove: (value: number | ((n: number) => number)) => void;
  activeId: number | null;
  step: number | null;
  price: number | null;
  bins: { binId: number; x: number; y: number }[];
  weights: Weight[];
  invert: boolean;
  onInvert: () => void;
  pairLabel: string;
  onReset: () => void;
}) {
  const min = activeId != null && step != null ? binPrice(activeId - below, step) : null;
  const max = activeId != null && step != null ? binPrice(activeId + above, step) : null;
  const shownMin = invert && max ? 1 / max : min;
  const shownMax = invert && min ? 1 / min : max;
  const shownPrice = price == null ? null : invert ? 1 / price : price;
  const track = useRef<HTMLDivElement>(null);
  const windowBins = Math.max(below, above, 48) + 12;

  function move(which: "min" | "max", clientX: number) {
    const node = track.current;
    if (!node || activeId == null) return;
    const rect = node.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const bin = Math.round(activeId - windowBins + t * windowBins * 2);
    if (which === "min") setBelow(Math.max(0, activeId - bin));
    else setAbove(Math.max(0, bin - activeId));
  }

  function preset(percent: number | "full") {
    if (step == null || activeId == null) return;
    if (percent === "full") {
      const ids = bins.map((bin) => bin.binId);
      if (ids.length > 1) {
        setBelow(Math.max(0, activeId - Math.min(...ids)));
        setAbove(Math.max(0, Math.max(...ids) - activeId));
      } else {
        setBelow(140);
        setAbove(140);
      }
      return;
    }
    const count = binsForPercent(step, percent);
    setBelow(count);
    setAbove(count);
  }

  const maxLiq = Math.max(...bins.map((bin) => bin.x + bin.y), 1);
  const visible = bins.filter((bin) => activeId != null && Math.abs(bin.binId - activeId) <= windowBins);

  return (
    <div className="mt-4">
      <div className="flex h-8 items-center justify-between">
        <span>Price range</span>
        <span className="flex items-center gap-2">
          <button type="button" className="text-quiet hover:text-foreground" onClick={onInvert}>{pairLabel}</button>
          <button type="button" className="text-quiet hover:text-foreground" onClick={onReset}>Reset</button>
        </span>
      </div>
      <div className="mt-2 border-[0.5px] border-[#a7a79f4d] p-3">
        <WeightPreview weights={weights} activeId={activeId} />
        <div ref={track} className="relative mt-3 h-16">
          <div className="absolute inset-x-0 bottom-2 flex h-8 items-end gap-px">
            {visible.map((bin, index) => (
              <div key={`${bin.binId}-${index}`} className="flex-1 bg-[#303030]" style={{ height: `${((bin.x + bin.y) / maxLiq) * 100}%` }} />
            ))}
          </div>
          <div className="absolute top-0 bottom-2 bg-[#F5C518]/20" style={{ left: `${((windowBins - below) / (windowBins * 2)) * 100}%`, right: `${((windowBins - above) / (windowBins * 2)) * 100}%` }} />
          <div className="absolute top-0 bottom-2 w-px bg-[#F5C518]" style={{ left: "50%" }} />
          <Handle left={((windowBins - below) / (windowBins * 2)) * 100} label="Minimum price" onDown={(event) => drag(event, (x) => move("min", x))} />
          <Handle left={((windowBins + above) / (windowBins * 2)) * 100} label="Maximum price" onDown={(event) => drag(event, (x) => move("max", x))} />
        </div>
      </div>
      <div className="mt-2 flex gap-1">
        {([["±5%", 0.05], ["±10%", 0.1], ["±25%", 0.25]] as const).map(([label, percent]) => (
          <button key={label} type="button" className="h-7 flex-1 border-[0.5px] border-[#a7a79f4d] text-quiet hover:border-primary hover:text-foreground" onClick={() => preset(percent)}>{label}</button>
        ))}
        <button type="button" className="h-7 flex-1 border-[0.5px] border-[#a7a79f4d] text-quiet hover:border-primary hover:text-foreground" onClick={() => preset("full")}>Full</button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <PriceCard label="Min price" price={shownMin} current={shownPrice} onMinus={() => setBelow((n) => n + 1)} onPlus={() => setBelow((n) => Math.max(0, n - 1))} onCommit={(next) => commitPrice(next, "min", invert, price, step, setBelow, setAbove)} />
        <PriceCard label="Max price" price={shownMax} current={shownPrice} onMinus={() => setAbove((n) => Math.max(0, n - 1))} onPlus={() => setAbove((n) => n + 1)} onCommit={(next) => commitPrice(next, "max", invert, price, step, setBelow, setAbove)} />
      </div>
    </div>
  );
}

function drag(event: ReactPointerEvent<HTMLButtonElement>, move: (x: number) => void) {
  move(event.clientX);
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const onMove = (ev: PointerEvent) => move(ev.clientX);
  const onUp = () => {
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", onUp);
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", onUp);
}

function Handle({ left, label, onDown }: { left: number; label: string; onDown: (event: ReactPointerEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" aria-label={label} onPointerDown={onDown} className="absolute top-1 h-12 w-3 -translate-x-1/2 border-[0.5px] border-[#F5C518] bg-[#101010] hover:bg-[#F5C518] focus-visible:bg-[#F5C518]" style={{ left: `${left}%` }} />
  );
}

function WeightPreview({ weights, activeId }: { weights: Weight[]; activeId: number | null }) {
  const max = Math.max(...weights.map((row) => row.weight), 1);
  const step = Math.max(1, Math.ceil(weights.length / 42));
  const shown = weights.filter((_, index) => index % step === 0);
  if (!shown.length) return <p className="py-6 text-center text-faint">Distribution appears once the pool bins load.</p>;
  return (
    <div className="flex h-16 items-end gap-px">
      {shown.map((row) => (
        <div key={row.binId} title={`Bin ${row.binId}`} className="flex-1" style={{ height: `${Math.max(8, (row.weight / max) * 100)}%`, background: row.binId === activeId ? "#F5C518" : row.binId < (activeId ?? 0) ? "#7ec8e3" : "#F5C518" }} />
      ))}
    </div>
  );
}

function PriceCard({ label, price, current, onMinus, onPlus, onCommit }: { label: string; price: number | null; current: number | null; onMinus: () => void; onPlus: () => void; onCommit: (value: number) => void }) {
  const pct = price != null && current ? (price / current - 1) * 100 : null;
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (price == null ? "" : fmt(price));
  return (
    <div className="border-[0.5px] border-[#a7a79f4d] px-1.5 py-1">
      <p className="text-[11px] text-faint">{label}</p>
      <input value={text} onChange={(event) => setDraft(event.target.value)} onBlur={() => { const next = Number(text); if (Number.isFinite(next) && next > 0) onCommit(next); setDraft(null); }} onKeyDown={(event) => { if (event.key === "Enter") { const next = Number(text); if (Number.isFinite(next) && next > 0) onCommit(next); setDraft(null); } }} className="nums h-[18px] w-full bg-transparent text-[12px] leading-none outline-none focus:text-brand" />
      <div className="mt-2 flex h-6 items-center justify-between">
        <span className="nums text-[11px] text-quiet">{pct == null ? "n/a" : `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`}</span>
        <span className="flex">
          <button type="button" className="h-6 w-6 border-[0.5px] border-[#a7a79f4d] hover:border-primary" onClick={onMinus} aria-label={`Decrease ${label}`}>−</button>
          <button type="button" className="h-6 w-6 border-[0.5px] border-[#a7a79f4d] hover:border-primary" onClick={onPlus} aria-label={`Increase ${label}`}>+</button>
        </span>
      </div>
    </div>
  );
}

function commitPrice(next: number, edge: "min" | "max", invert: boolean, price: number | null, step: number | null, setBelow: (value: number | ((n: number) => number)) => void, setAbove: (value: number | ((n: number) => number)) => void) {
  if (price == null || step == null || next <= 0) return;
  const poolPrice = invert ? 1 / next : next;
  const bins = Math.max(0, Math.round(Math.abs(Math.log(poolPrice / price) / Math.log(1 + step / 10_000))));
  const isMin = invert ? edge === "max" : edge === "min";
  if (isMin) setBelow(bins);
  else setAbove(bins);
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
