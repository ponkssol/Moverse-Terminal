import { loadPoolDetail } from "@/lib/detail";

export async function GET(request: Request, ctx: RouteContext<"/api/pool/[chain]/[address]">) {
  const { chain, address } = await ctx.params;
  const tf = new URL(request.url).searchParams.get("tf") || "1h";
  try {
    const detail = await loadPoolDetail(chain, address, tf);
    if (!detail) return Response.json({ error: "Pool not found on the public feeds." }, { status: 404 });
    return Response.json(detail, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pool lookup failed";
    return Response.json({ error: message }, { status: 503 });
  }
}
