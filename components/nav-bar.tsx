"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export function NavBar({
  query,
  onQuery,
  poolCount,
  scanning,
  onScan,
  alertsOn,
  onAlerts,
  alertNote,
}: {
  query: string;
  onQuery: (value: string) => void;
  poolCount: number | null;
  scanning: boolean;
  onScan: () => void;
  alertsOn: boolean;
  onAlerts: (value: boolean) => void;
  alertNote: string | null;
}) {
  return (
    <header className="sticky top-0 z-40 border-b-[0.5px] border-[#a7a79f4d] bg-[#161616]/85 backdrop-blur-md">
      <div className="flex h-[68px] items-center gap-3 px-4 md:gap-5 md:px-6">
        <div className="flex items-baseline gap-3">
          <span className="text-[15px] tracking-[-0.04em] text-foreground">RAKE</span>
          <span className="micro hidden text-faint sm:inline">Sol</span>
          <span className="micro text-foreground">Pools</span>
        </div>

        <div className="mx-auto hidden w-full max-w-md md:block">
          <Input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search token or mint"
            aria-label="Search token or mint"
            autoComplete="off"
            spellCheck={false}
            className="h-9 rounded-none border-[0.5px] border-[#a7a79f4d] bg-transparent text-foreground placeholder:text-faint"
          />
        </div>

        <div className="ml-auto flex items-center gap-3 md:ml-0 md:gap-4">
          <div className="hidden items-center gap-2 lg:flex">
            <span className="size-1.5 rounded-full bg-up" />
            <span className="micro text-quiet">
              Live{poolCount != null ? ` · ${poolCount} pools` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2" title={alertNote ?? "Sound and browser notification when a new pool clears"}>
            <button
              type="button"
              className="micro text-quiet hover:text-foreground"
              onClick={() => onAlerts(!alertsOn)}
            >
              Alerts
            </button>
            <Switch checked={alertsOn} onCheckedChange={onAlerts} aria-label="Pool alerts" />
          </div>
          <Button
            type="button"
            onClick={onScan}
            disabled={scanning}
            className="h-9 rounded-none px-3.5 text-[13px] font-normal tracking-wide"
          >
            {scanning ? "Scanning" : "Scan"}
          </Button>
        </div>
      </div>
    </header>
  );
}
