import "server-only";
import { notFound } from "next/navigation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A record id from the address bar. Anything that isn't an id shows "We couldn't find that" instead of a database error. */
export function idParam(v: string): string {
  if (!UUID.test(v)) notFound();
  return v;
}
