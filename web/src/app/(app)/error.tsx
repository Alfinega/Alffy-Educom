"use client";
import { BoundaryScreen } from "@/components/errors/boundary-screen";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <BoundaryScreen error={error} retry={retry} place="app" />;
}
