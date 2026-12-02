import { getScan } from "@/lib/scan";

export async function GET(request: Request) {
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  try {
    const data = await getScan({ fresh });
    return Response.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scan failed";
    return Response.json({ error: message }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
