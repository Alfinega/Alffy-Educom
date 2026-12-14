"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useOffline } from "@/components/offline-kit";

/** Fetch new messages every 5 seconds while the tab is visible (no websocket yet). */
export function LiveRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  const { online } = useOffline();
  useEffect(() => {
    if (!online) return; // offline: the saved copy stays put until the connection is back
    const t = setInterval(() => { if (document.visibilityState === "visible" && !document.activeElement?.matches("textarea:not(:placeholder-shown)")) router.refresh(); }, every);
    return () => clearInterval(t);
  }, [router, every, online]);
  return null;
}
