"use client";

import Link from "next/link";
import { Wordmark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";

export function NavBar({
  query,
  onQuery,
  poolCount,
  scanning,
  onScan,
  alertsOn,
  onAlerts,
  alertNote,
  section = "home",
}: {
  section?: "home" | "explore" | "pool";
  query?: string;
  onQuery?: (value: string) => void;
  poolCount?: number | null;
  scanning?: boolean;
  onScan?: () => void;
  alertsOn?: boolean;
  onAlerts?: (value: boolean) => void;
  alertNote?: string | null;
}) {
  const explore = section === "explore";
  return (
    <header className="sticky top-0 z-40 border-b-[0.5px] border-[#a7a79f4d] bg-[#161616]/85 backdrop-blur-md">
      <div className="flex h-10 items-center gap-2 px-3 md:gap-3 md:px-4">
        <Link href="/" aria-label="Moverse home">
          <Wordmark />
        </Link>
        <nav className="flex items-center" aria-label="Sections">
          <Link
            href="/explore"
            className={cn(
              "px-2 text-[12px] tracking-[-0.01em]",
              section === "explore" || section === "pool" ? "text-foreground" : "text-quiet hover:text-foreground",
            )}
          >
            Explore
          </Link>
        </nav>

        {explore && onQuery ? (
          <div className="mx-auto hidden w-full max-w-md md:block">
            <Input
              value={query ?? ""}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Search token or mint"
              aria-label="Search token or mint"
              autoComplete="off"
              spellCheck={false}
              className="h-[26px] rounded-full border-[0.5px] border-[#a7a79f4d] bg-[#1c1c1c] px-3 text-[12px] text-foreground placeholder:text-faint"
            />
          </div>
        ) : (
          <div className="flex-1" />
        )}

        <div className="ml-auto flex items-center gap-3 md:ml-0 md:gap-4">
          {explore && poolCount != null ? (
            <div className="hidden items-center gap-2 lg:flex">
              <span className="size-1.5 rounded-full bg-up" />
              <span className="micro text-quiet">Live · {poolCount}</span>
            </div>
          ) : null}
          {explore && onAlerts ? (
            <div className="flex items-center gap-2" title={alertNote ?? "Sound and a browser notification when a new pool clears"}>
              <button type="button" className="text-[12px] text-quiet hover:text-foreground" onClick={() => onAlerts(!alertsOn)}>
                Alerts
              </button>
              <Switch checked={!!alertsOn} onCheckedChange={onAlerts} aria-label="Pool alerts" />
            </div>
          ) : null}
          {explore && onScan ? (
            <Button type="button" onClick={onScan} disabled={scanning} className="h-[26px] rounded-none px-2.5 text-[12px] font-medium tracking-[-0.01em]">
              {scanning ? "Scanning" : "Scan"}
            </Button>
          ) : (
            <Link href="/explore" className="inline-flex h-[26px] items-center bg-primary px-2.5 text-[12px] font-medium tracking-[-0.01em] text-primary-foreground">
              Open explore
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
