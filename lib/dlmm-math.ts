/** Meteora DLMM weight and auto-fill, ported from @meteora-ag/dlmm helpers. */

const MAX_WEIGHT = 2000;
const MIN_WEIGHT = 200;

export type Weight = { binId: number; weight: number };
export type Strategy = "spot" | "curve" | "bidask";

export function binPrice(binId: number, binStep: number) {
  return (1 + binStep / 10_000) ** binId;
}

export function weightsFor(strategy: Strategy, minBinId: number, maxBinId: number, activeId: number): Weight[] {
  const rows: Weight[] = [];
  if (strategy === "spot") {
    for (let i = minBinId; i <= maxBinId; i++) rows.push({ binId: i, weight: 1 });
    return rows;
  }
  const diff = MAX_WEIGHT - MIN_WEIGHT;
  const down = activeId > minBinId ? Math.floor(diff / (activeId - minBinId)) : 0;
  const up = maxBinId > activeId ? Math.floor(diff / (maxBinId - activeId)) : 0;
  for (let i = minBinId; i <= maxBinId; i++) {
    if (strategy === "curve") {
      const weight = i < activeId ? MAX_WEIGHT - (activeId - i) * down : i > activeId ? MAX_WEIGHT - (i - activeId) * up : MAX_WEIGHT;
      rows.push({ binId: i, weight });
    } else {
      const weight = i < activeId ? MIN_WEIGHT + (activeId - i) * down : i > activeId ? MIN_WEIGHT + (i - activeId) * up : MIN_WEIGHT;
      rows.push({ binId: i, weight });
    }
  }
  return rows;
}

type FillArgs = {
  strategy: Strategy;
  activeId: number;
  binStep: number;
  minBinId: number;
  maxBinId: number;
  amountBase: number;
  activeBase: number;
  activeQuote: number;
  weights?: Weight[];
};

/** Quote-side amount that balances a base-side deposit. Amounts are whole tokens. */
export function fillQuote(args: FillArgs) {
  return fillSide(args, "quote");
}

export function fillBase(args: Omit<FillArgs, "amountBase"> & { amountQuote: number }) {
  return fillSide({ ...args, amountBase: args.amountQuote }, "base");
}

export function binsForPercent(step: number, percent: number) {
  const factor = 1 + step / 10_000;
  if (!(factor > 1) || percent <= 0) return 1;
  return Math.max(1, Math.round(Math.log(1 + percent) / Math.log(factor)));
}

function fillSide(args: FillArgs, side: "quote" | "base") {
  if (!Number.isFinite(args.amountBase) || args.amountBase <= 0) return 0;
  const weights = args.weights?.length ? args.weights : weightsFor(args.strategy, args.minBinId, args.maxBinId, args.activeId);
  const active = weights.find((row) => row.binId === args.activeId);
  let weightBase = 0;
  let weightQuote = 0;
  if (active && (args.activeBase > 0 || args.activeQuote > 0)) {
    const price = binPrice(args.activeId, args.binStep);
    if (args.activeBase > 0) {
      weightBase = active.weight / (price + args.activeQuote / args.activeBase);
    }
    if (args.activeQuote > 0) {
      weightQuote = active.weight / (1 + (price * args.activeBase) / args.activeQuote);
    }
  } else if (active) {
    const price = binPrice(args.activeId, args.binStep);
    weightBase = active.weight / (price * 2);
    weightQuote = active.weight / 2;
  }
  for (const row of weights) {
    if (row.binId < args.activeId) weightQuote += row.weight;
    if (row.binId > args.activeId) weightBase += row.weight / binPrice(row.binId, args.binStep);
    if (!active && row.binId === args.activeId) weightBase += row.weight / binPrice(row.binId, args.binStep);
  }
  if (side === "quote") {
    const scale = weightBase === 0 ? 1 : args.amountBase / weightBase;
    return scale * weightQuote;
  }
  const scale = weightQuote === 0 ? 1 : args.amountBase / weightQuote;
  return scale * weightBase;
}

export function rangeFromBins(activeId: number, binStep: number, bins: number) {
  const half = Math.floor((bins - 1) / 2);
  const minBinId = activeId - half;
  const maxBinId = activeId + (bins - 1 - half);
  return {
    minBinId,
    maxBinId,
    min: binPrice(minBinId, binStep),
    max: binPrice(maxBinId, binStep),
  };
}

/** Rent that matches Meteora's published position account cost for up to 70 bins. */
export function positionCost(bins: number) {
  const positions = Math.max(1, Math.ceil(bins / 70));
  const rent = positions * 0.0419;
  const extension = bins <= 70 * positions ? 0 : null;
  const tx = positions * 0.00005;
  return {
    positions,
    rent,
    extension,
    tx,
    refundable: rent,
    total: extension == null ? null : rent + extension + tx,
  };
}
