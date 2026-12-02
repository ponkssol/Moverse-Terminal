import type { FeeKind, Pool } from "@/lib/types";

export function usd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${sign}$${trim(abs / 1_000_000_000, 2)}B`;
  if (abs >= 1_000_000) return `${sign}$${trim(abs / 1_000_000, 2)}M`;
  if (abs >= 1_000) return `${sign}$${trim(abs / 1_000, abs >= 100_000 ? 0 : 1)}K`;
  if (abs >= 1) return `${sign}$${trim(abs, 0)}`;
  return `${sign}$${trim(abs, 2)}`;
}

function trim(n: number, digits: number): string {
  return n.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

export function ratio(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 100) return `${n.toFixed(0)}×`;
  if (n >= 10) return `${n.toFixed(1)}×`;
  return `${n.toFixed(2)}×`;
}

export function ageLabel(createdAt: number | null, now: number): string {
  if (createdAt == null) return "—";
  const s = Math.max(0, (now - createdAt) / 1000);
  if (s < 90) return `${Math.max(1, Math.round(s))}s`;
  if (s < 90 * 60) return `${Math.round(s / 60)}m`;
  if (s < 48 * 3600) return `${Math.round(s / 3600)}h`;
  const days = s / 86400;
  if (days < 10) return `${days.toFixed(1).replace(/\.0$/, "")}d`;
  return `${Math.round(days)}d`;
}

export function pctChange(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

export function formatFeePct(pct: number): string {
  if (pct >= 1) return trim(pct, 2);
  return pct.toFixed(2);
}

export function feeLabel(pool: Pick<Pool, "feePct" | "feeKind">): string {
  if (pool.feeKind === "unknown" || pool.feePct == null) {
    return pool.feeKind === "dlmm" ? "DLMM" : "unknown";
  }
  return `${formatFeePct(pool.feePct)}%`;
}

export function feeKindLabel(kind: FeeKind): string | null {
  if (kind === "dlmm") return "DLMM";
  return null;
}

export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function ago(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function pairLabel(labels: string[]): string | null {
  if (labels.includes("DLMM")) return "DLMM";
  if (labels.includes("CLMM")) return "CLMM";
  if (labels.includes("CPMM")) return "CPMM";
  if (labels.includes("wp")) return "Whirlpool";
  return labels[0] ?? null;
}

export function dirClass(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n === 0) return "text-quiet";
  return n > 0 ? "text-up" : "text-down";
}

export function toneClass(pass: boolean | null): string {
  if (pass === null) return "text-quiet";
  return pass ? "text-up" : "text-down";
}
