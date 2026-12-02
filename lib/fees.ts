import { b58encode } from "@/lib/base58";
import type { FeeKind } from "@/lib/types";

// Layouts checked against mainnet accounts on 2026-12-02.
// Orca Whirlpool fee_rate is a u16 at byte 45, in hundredths of a basis point.
// Raydium AMM v4 trade fee is numerator u64 @ 144 / denominator u64 @ 152.
// Raydium CPMM stores the fee on AmmConfig (pubkey at byte 8): trade_fee_rate u64 @ 12 / 1e6.
// Raydium CLMM stores it on AmmConfig (pubkey at byte 9): trade_fee_rate u32 @ 47 / 1e6.
// Meteora DLMM base fee = base_factor (u16 @ 8) * bin_step (u16 @ 80) * 10 * 10^power / 1e9.
// power is base_fee_power_factor at byte 34. Variable fee is extra and not included.

export const PROGRAMS = {
  orca: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  rayV4: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  rayCpmm: "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  rayClmm: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  meteoraDlmm: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
} as const;

export type FeeResolution = {
  feePct: number | null;
  feeKind: FeeKind;
};

export type PoolFeeProbe =
  | { status: "resolved"; fee: FeeResolution }
  | { status: "config"; program: "cpmm" | "clmm"; config: string }
  | { status: "unknown" };

function view(data: Uint8Array): DataView {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function u16(data: Uint8Array, offset: number): number {
  return view(data).getUint16(offset, true);
}

function u32(data: Uint8Array, offset: number): number {
  return view(data).getUint32(offset, true);
}

function u64(data: Uint8Array, offset: number): bigint {
  return view(data).getBigUint64(offset, true);
}

function sane(pct: number): boolean {
  return Number.isFinite(pct) && pct > 0 && pct <= 10;
}

export function probePoolFee(owner: string, data: Uint8Array): PoolFeeProbe {
  if (owner === PROGRAMS.orca && data.length >= 47) {
    const pct = (u16(data, 45) / 1_000_000) * 100;
    return sane(pct)
      ? { status: "resolved", fee: { feePct: pct, feeKind: "fixed" } }
      : { status: "unknown" };
  }

  if (owner === PROGRAMS.rayV4 && data.length >= 160) {
    const den = u64(data, 152);
    if (den === 0n) return { status: "unknown" };
    const pct = (Number(u64(data, 144)) / Number(den)) * 100;
    return sane(pct)
      ? { status: "resolved", fee: { feePct: pct, feeKind: "fixed" } }
      : { status: "unknown" };
  }

  if (owner === PROGRAMS.rayCpmm && data.length >= 40) {
    return { status: "config", program: "cpmm", config: b58encode(data.subarray(8, 40)) };
  }

  if (owner === PROGRAMS.rayClmm && data.length >= 41) {
    return { status: "config", program: "clmm", config: b58encode(data.subarray(9, 41)) };
  }

  if (owner === PROGRAMS.meteoraDlmm) {
    if (data.length < 82) return { status: "resolved", fee: { feePct: null, feeKind: "dlmm" } };
    const base = u16(data, 8);
    const step = u16(data, 80);
    const power = data[34] ?? 0;
    if (power > 2 || base === 0 || step === 0) {
      return { status: "resolved", fee: { feePct: null, feeKind: "dlmm" } };
    }
    const pct = ((base * step * 10 * 10 ** power) / 1e9) * 100;
    return {
      status: "resolved",
      fee: { feePct: sane(pct) ? pct : null, feeKind: "dlmm" },
    };
  }

  return { status: "unknown" };
}

export function feeFromConfig(program: "cpmm" | "clmm", data: Uint8Array): number | null {
  if (program === "cpmm") {
    if (data.length < 20) return null;
    const pct = (Number(u64(data, 12)) / 1_000_000) * 100;
    return sane(pct) ? pct : null;
  }
  if (data.length < 51) return null;
  const pct = (u32(data, 47) / 1_000_000) * 100;
  return sane(pct) ? pct : null;
}
