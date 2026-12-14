"use client";
import { BoundaryScreen } from "@/components/errors/boundary-screen";

export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  return <div className="mx-auto max-w-6xl px-5"><BoundaryScreen error={error} retry={retry} place="site" /></div>;
}
