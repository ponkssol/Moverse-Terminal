import { loadPoolDetail, loadTrades } from "@/lib/detail";
import { loadSwimmers } from "@/lib/swimmers";
import { loadTokenPools } from "@/lib/token-pools";

export async function GET(request: Request, ctx: RouteContext<"/api/pool/[chain]/[address]">) {
  const { chain, address } = await ctx.params;
  const url = new URL(request.url);
  const tf = url.searchParams.get("tf") || "1h";
  try {
    const part = url.searchParams.get("part");
    if (part === "trades") {
      const trades = await loadTrades(chain, address);
      return Response.json({ trades, scannedAt: Date.now() }, { headers: { "cache-control": "no-store" } });
    }
    if (part === "pools") {
      const list = await loadTokenPools(chain, url.searchParams.get("mint") || "");
      return Response.json(list, { headers: { "cache-control": "no-store" } });
    }
    if (part === "swimmers") {
      const list = await loadSwimmers(chain, address);
      return Response.json(list, { headers: { "cache-control": "no-store" } });
    }
    const detail = await loadPoolDetail(chain, address, tf);
    if (!detail) return Response.json({ error: "Pool not found on the public feeds." }, { status: 404 });
    return Response.json(detail, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pool lookup failed";
    return Response.json({ error: message }, { status: 503 });
  }
}
