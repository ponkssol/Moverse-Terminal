import { loadMeteoraList } from "@/lib/meteora";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const timeframe = url.searchParams.get("timeframe") || "24h";
  const type = url.searchParams.get("type") || "all";
  try {
    const pools = await loadMeteoraList(timeframe, type);
    return Response.json({ pools }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Meteora list failed";
    return Response.json({ error: message, pools: [] }, { status: 503 });
  }
}
