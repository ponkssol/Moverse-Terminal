export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <rect width="18" height="18" fill="#F5C518" />
      <path
        fill="#1c1c1c"
        d="M3.6 14.2V3.8h2.15l3.25 5.7 3.25-5.7h2.15v10.4h-1.85V7.4L9.35 12.2H8.65L5.45 7.4v6.8H3.6Z"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <Mark />
      <span className="text-[16px] leading-none font-medium tracking-[-0.03em] text-foreground">Moverse</span>
    </span>
  );
}
