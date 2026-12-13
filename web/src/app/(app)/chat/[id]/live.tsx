"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Fetch new messages every 5 seconds while the tab is visible (no websocket yet). */
export function LiveRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !document.activeElement?.matches("textarea:not(:placeholder-shown)")) router.refresh(); }, every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
