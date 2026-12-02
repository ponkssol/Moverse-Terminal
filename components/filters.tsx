"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ChainMark } from "@/components/chain-mark";
import { CHAINS } from "@/lib/chains";
import type { ChainId } from "@/lib/chains";
import { DEXES, defaultFilters, type Filters } from "@/lib/criteria";
import { usd } from "@/lib/format";
import type { DexGroup } from "@/lib/types";
import { cn } from "cn";

export function Filters({
  filters,
  onChange,
  query,
  onQuery,
  chainStatus,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  query: string;
  onQuery: (value: string) => void;
  chainStatus?: { id: ChainId; status: "ok" | "empty" }[];
}) {
  function patch(partial: Partial<Filters>) {
    onChange({ ...filters, ...partial });
  }

  function toggleChain(id: ChainId) {
    const has = filters.chains.includes(id);
    patch({ chains: has ? filters.chains.filter((chain) => chain !== id) : [...filters.chains, id] });
  }

  function toggleDex(id: DexGroup) {
    const has = filters.dexes.includes(id);
    patch({ dexes: has ? filters.dexes.filter((dex) => dex !== id) : [...filters.dexes, id] });
  }

  return (
    <section className="mt-6">
      <div className="mb-3 md:hidden">
        <Input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search token or mint"
          aria-label="Search token or mint"
          autoComplete="off"
          spellCheck={false}
          className="h-[26px] rounded-full border-[0.5px] border-[#a7a79f4d] bg-[#1c1c1c] px-3 text-[12px] text-foreground placeholder:text-faint"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-1 inline-flex bg-panel-2 p-0.5" role="tablist" aria-label="Pool view">
          <button
            type="button"
            role="tab"
            aria-selected={!filters.passesOnly}
            onClick={() => patch({ passesOnly: false })}
            className={tabClass(!filters.passesOnly)}
          >
            All
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filters.passesOnly}
            onClick={() => patch({ passesOnly: true })}
            className={tabClass(filters.passesOnly)}
          >
            Passes
          </button>
        </div>
        <Criterion
          label={`Age < ${trimNum(filters.maxAgeH)}h`}
          on={filters.ageOn}
          onToggle={(ageOn) => patch({ ageOn })}
        >
          <p className="text-[13px] leading-snug text-quiet">Pool must be younger than this.</p>
          <NumField
            value={filters.maxAgeH}
            onChange={(maxAgeH) => patch({ maxAgeH })}
            presets={[1, 6, 12, 24, 72]}
            formatPreset={(value) => `${trimNum(value)}h`}
          />
        </Criterion>
        <Criterion
          label={`Liq ≥ ${usd(filters.minLiq)}`}
          on={filters.liqOn}
          onToggle={(liqOn) => patch({ liqOn })}
        >
          <p className="text-[13px] leading-snug text-quiet">Minimum pool liquidity, in USD.</p>
          <NumField
            value={filters.minLiq}
            onChange={(minLiq) => patch({ minLiq })}
            presets={[10_000, 50_000, 100_000, 250_000]}
            formatPreset={usd}
          />
        </Criterion>
        <Criterion
          label={`24h ≥ ${trimNum(filters.minRatio)}× liq`}
          on={filters.ratioOn}
          onToggle={(ratioOn) => patch({ ratioOn })}
        >
          <p className="text-[13px] leading-snug text-quiet">24h volume has to be at least this multiple of liquidity.</p>
          <NumField
            value={filters.minRatio}
            onChange={(minRatio) => patch({ minRatio })}
            presets={[5, 10, 20, 50]}
            formatPreset={(value) => `${trimNum(value)}×`}
          />
        </Criterion>
        <Criterion
          label={`1h vol ≥ ${usd(filters.minVol1h)}`}
          on={filters.volOn}
          onToggle={(volOn) => patch({ volOn })}
        >
          <p className="text-[13px] leading-snug text-quiet">Minimum volume in the last hour.</p>
          <NumField
            value={filters.minVol1h}
            onChange={(minVol1h) => patch({ minVol1h })}
            presets={[10_000, 50_000, 100_000, 250_000]}
            formatPreset={usd}
          />
        </Criterion>
        <Criterion
          label={`Fee ≥ ${trimNum(filters.minFeePct)}%`}
          on={filters.feeOn}
          onToggle={(feeOn) => patch({ feeOn })}
        >
          <p className="text-[13px] leading-snug text-quiet">
            Fixed fee tier, or any Meteora DLMM. Unknown fees fail this check.
          </p>
          <NumField
            value={filters.minFeePct}
            onChange={(minFeePct) => patch({ minFeePct })}
            presets={[0.04, 0.25, 0.3, 1]}
            formatPreset={(value) => `${trimNum(value)}%`}
          />
        </Criterion>
        <button
          type="button"
          aria-pressed={filters.authOn}
          onClick={() => patch({ authOn: !filters.authOn })}
          className={pillClass(filters.authOn)}
        >
          Mint + freeze revoked
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...defaultFilters, query: filters.query })}
          className="micro h-8 px-2 text-faint hover:text-foreground"
        >
          Reset
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="micro mr-1 text-faint">Chain</span>
        <button
          type="button"
          aria-pressed={filters.chains.length === 0}
          title="All chains"
          aria-label="All chains"
          onClick={() => patch({ chains: [] })}
          className={dexClass(filters.chains.length === 0)}
        >
          All
        </button>
        {CHAINS.map((chain) => {
          const on = filters.chains.includes(chain.id);
          const empty = chainStatus?.find((row) => row.id === chain.id)?.status === "empty";
          const tip = empty ? `${chain.name} · no data yet` : chain.name;
          return (
            <button
              key={chain.id}
              type="button"
              aria-pressed={on}
              aria-label={tip}
              title={tip}
              onClick={() => toggleChain(chain.id)}
              className={`grid h-7 w-7 place-items-center border-[0.5px] ${on ? "border-primary bg-primary" : "border-[#a7a79f4d] bg-transparent"} ${empty ? "opacity-45" : ""}`}
            >
              <ChainMark id={chain.id} size={14} />
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="micro mr-1 text-faint">Dex</span>
        <button
          type="button"
          aria-pressed={filters.dexes.length === 0}
          onClick={() => patch({ dexes: [] })}
          className={dexClass(filters.dexes.length === 0)}
        >
          All
        </button>
        {DEXES.map((dex) => (
          <button
            key={dex.id}
            type="button"
            aria-pressed={filters.dexes.includes(dex.id)}
            onClick={() => toggleDex(dex.id)}
            className={dexClass(filters.dexes.includes(dex.id))}
          >
            {dex.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function tabClass(on: boolean) {
  return cn(
    "h-7 px-3 text-[12px] font-medium tracking-[0.04em] uppercase",
    on ? "bg-primary text-primary-foreground" : "text-quiet hover:text-foreground",
  );
}

function pillClass(on: boolean) {
  return cn(
    "micro inline-flex h-7 items-center rounded-full border-[0.5px] px-2.5",
    on ? "border-[#f5c518]/60 text-foreground" : "border-transparent text-faint hover:text-quiet",
  );
}

function dexClass(on: boolean) {
  return cn(
    "micro inline-flex h-7 items-center rounded-full border-[0.5px] px-2.5",
    on ? "border-primary bg-primary text-primary-foreground" : "border-[#a7a79f4d] text-quiet hover:text-foreground",
  );
}

function Criterion({
  label,
  on,
  onToggle,
  children,
}: {
  label: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger className={pillClass(on)}>{label}</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className="w-72 rounded-none border-[0.5px] border-[#a7a79f4d] bg-panel-2 p-3 text-foreground shadow-none ring-0"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="micro text-quiet">Require</span>
          <Switch checked={on} onCheckedChange={onToggle} aria-label={`Require ${label}`} />
        </div>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function NumField({
  value,
  onChange,
  presets,
  formatPreset,
}: {
  value: number;
  onChange: (value: number) => void;
  presets: number[];
  formatPreset: (value: number) => string;
}) {
  const [text, setText] = useState(String(value));
  const [source, setSource] = useState(value);
  if (value !== source) {
    setSource(value);
    setText(String(value));
  }

  return (
    <div className="mt-3">
      <Input
        value={text}
        inputMode="decimal"
        onChange={(event) => {
          setText(event.target.value);
          const next = Number(event.target.value.replace(/[$,x×%\s,]/gi, ""));
          if (event.target.value.trim() !== "" && Number.isFinite(next) && next >= 0) onChange(next);
        }}
        className="nums h-[26px] rounded-none border-[0.5px] border-[#a7a79f4d] bg-background text-[12px] text-foreground"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            className={cn(
              "micro h-7 rounded-full border-[0.5px] px-2",
              preset === value ? "border-primary bg-primary text-primary-foreground" : "border-[#a7a79f4d] text-quiet hover:text-foreground",
            )}
          >
            {formatPreset(preset)}
          </button>
        ))}
      </div>
    </div>
  );
}

function trimNum(value: number): string {
  return String(value).replace(/(\.\d*?)0+$/, "$1").replace(/\.0$/, "");
}
