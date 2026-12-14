"use client";
import { BoundaryScreen } from "@/components/errors/boundary-screen";

/** Sign-in, account and start pages, and errors in the app or site layouts themselves. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return <BoundaryScreen error={error} retry={retry} place="root" />;
}
