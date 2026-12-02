import { chainById, type ChainId } from "@/lib/chains";

export function ChainMark({ id, size = 16 }: { id: ChainId; size?: number }) {
  const color = chainById(id)?.color ?? "#303030";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect width="16" height="16" fill={color} />
      <Mark id={id} />
    </svg>
  );
}

function Mark({ id }: { id: ChainId }) {
  const ink = "#101010";
  if (id === "solana") {
    return (
      <g fill={ink}>
        <rect x="3" y="3.2" width="10" height="1.7" transform="skewX(-18)" />
        <rect x="3" y="7.1" width="10" height="1.7" transform="skewX(-18)" />
        <rect x="3" y="11" width="10" height="1.7" transform="skewX(-18)" />
      </g>
    );
  }
  if (id === "ethereum") {
    return <path fill={ink} d="M8 1.8 12.2 8.1 8 6.6 3.8 8.1 8 1.8Zm0 12.4 4.2-6.1L8 9.6 3.8 8.1 8 14.2Z" />;
  }
  if (id === "bsc") {
    return <path fill={ink} d="M8 2.2 10.2 4.4 8 6.6 5.8 4.4 8 2.2Zm-3.6 3.6L6.6 8 4.4 10.2 2.2 8 4.4 5.8Zm7.2 0L13.8 8 11.6 10.2 9.4 8l2.2-2.2ZM8 9.4l2.2 2.2L8 13.8 5.8 11.6 8 9.4Z" />;
  }
  if (id === "base") {
    return <circle cx="8" cy="8" r="3.2" fill="none" stroke={ink} strokeWidth="1.6" />;
  }
  if (id === "hyperevm") {
    return <path fill={ink} d="M8 2.4c2.6 2.8 4 4.7 4 6.7a4 4 0 0 1-8 0c0-2 1.4-3.9 4-6.7Z" />;
  }
  if (id === "robinhood") {
    return <path fill={ink} d="M8.2 2.2c2.8.4 4.6 2.4 4.4 5.2-.2 2.2-1.6 3.6-3.4 4.2 1.2.4 2.2 1.2 2.6 2.4H8.6c-.3-.8-1-1.3-2.2-1.5 1.3-1 2-2.2 2-3.8 0-1.6-.8-2.6-2.2-2.8v7.1H4.8V3.4c1.2-.2 2.2-.4 3.4-1.2Z" />;
  }
  return <path fill={ink} d="M8 2.4 13 13.2H3L8 2.4Zm0 3.2L5.6 11.4h4.8L8 5.6Z" />;
}
