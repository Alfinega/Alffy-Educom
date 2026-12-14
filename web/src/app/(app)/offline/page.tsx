import type { Metadata } from "next";
import { requireCtx } from "@/lib/auth";
import { OfflineStatus } from "./status";

export const metadata: Metadata = { title: "Offline" };

export default async function OfflinePage({ searchParams }: { searchParams: Promise<{ warm?: string }> }) {
  await requireCtx();
  const sp = await searchParams;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Offline</h1>
        <p className="muted">EDUCOM keeps every page you can open, and its data, on this device, so you can keep working without internet. Changes you make offline are sent, in order, as soon as you&apos;re back online.</p>
      </div>
      <OfflineStatus auto={sp.warm === "1"} />
    </div>
  );
}
