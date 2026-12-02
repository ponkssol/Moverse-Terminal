import { Suspense } from "react";
import { PoolTerminal } from "@/components/pool-terminal";

export default function PoolPage({ params }: { params: Promise<{ chain: string; address: string }> }) {
  return (
    <Suspense fallback={<p className="px-6 py-16 text-[14px] text-[#a7a79f]">Loading the pool…</p>}>
      <PoolGate params={params} />
    </Suspense>
  );
}

async function PoolGate({ params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  return <PoolTerminal chain={chain} address={address} />;
}
