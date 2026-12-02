import { CropMarks } from "@/components/crop-marks";
import { ago, clock, ratio, usd } from "@/lib/format";

export function Kpis({
  passing,
  topRatio,
  volume1h,
  scannedAt,
  now,
}: {
  passing: number;
  topRatio: number | null;
  volume1h: number;
  scannedAt: number | null;
  now: number;
}) {
  const items = [
    { label: "Pools passing", value: String(passing), tone: passing > 0 ? "text-up" : "text-foreground" },
    { label: "Highest vol / liq", value: ratio(topRatio), tone: "text-foreground" },
    { label: "Total 1h volume", value: usd(volume1h), tone: "text-foreground" },
    {
      label: "Last scan",
      value: scannedAt ? clock(scannedAt) : "—",
      hint: scannedAt ? ago(scannedAt, now) : "waiting",
      tone: "text-foreground",
    },
  ];

  return (
    <section className="relative mt-8 grid grid-cols-2 bg-panel lg:grid-cols-4">
      <CropMarks />
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`border-[#a7a79f4d] px-4 py-4 md:px-5 md:py-5 ${
            index === 0 ? "border-r-[0.5px] border-b-[0.5px] lg:border-b-0" : ""
          } ${index === 1 ? "border-b-[0.5px] lg:border-r-[0.5px] lg:border-b-0" : ""} ${
            index === 2 ? "border-r-[0.5px]" : ""
          }`}
        >
          <p className="micro text-faint">{item.label}</p>
          <p className={`nums mt-2 text-[28px] leading-none tracking-[-0.04em] md:text-[32px] ${item.tone}`}>
            {item.value}
          </p>
          {"hint" in item && item.hint ? <p className="micro mt-2 text-quiet">{item.hint}</p> : null}
        </div>
      ))}
    </section>
  );
}
