import { z } from "zod";

/** Turns FormData with dotted names ("student.firstName") into a nested object. Checkbox "on" → true. */
export function nest(fd: FormData, booleans: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const set = (path: string, v: unknown) => {
    const keys = path.split(".");
    let o = out as Record<string, unknown>;
    keys.slice(0, -1).forEach((k) => (o = (o[k] ??= {}) as Record<string, unknown>));
    o[keys[keys.length - 1]] = v;
  };
  for (const [k, v] of fd.entries()) if (!k.startsWith("$ACTION")) set(k, v === "on" ? true : v);
  for (const b of booleans) if (!fd.has(b)) set(b, false);
  return out;
}


/*
 * Zod readers for plain form fields, so no server action uses a raw fd.get().
 * Values come back exactly as the form sent them; a missing field is undefined, not null.
 */

/** A checkbox ("on") or a hidden yes flag ("1"). Anything else, or a missing field, is false. */
export const flag = z.preprocess((v) => v === "on" || v === "1" || v === "true", z.boolean());
/** A record id posted by a form. */
export const formId = z.uuid("That record wasn't found. Reload the page and try again.");
/** An optional id where "" means none (for example "whole school" in a campus picker). */
export const optionalId = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v), z.uuid("Choose an option from the list.").optional());
/** Free text with a length cap. Missing becomes "". */
export const text = (max: number) => z.preprocess((v) => v ?? "", z.string().max(max, `Keep this under ${max.toLocaleString("en-GB")} characters.`));
/** A YYYY-MM-DD date. */
export const isoDate = z.iso.date("Enter a valid date.");
/** Every value posted under one name (checkbox groups, multi-selects). */
export const many = <T extends z.ZodType>(item: T, max = 1000) => z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(item).max(max));

function raw(fd: FormData, keys: string[]) {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const all = fd.getAll(k);
    out[k] = all.length > 1 ? all : all[0];
  }
  return out;
}

/** Reads the named fields through Zod. Throws ZodError, which attempt() turns into form errors. */
export function readForm<S extends z.ZodRawShape>(fd: FormData, shape: S): z.output<z.ZodObject<S>> {
  return z.object(shape).parse(raw(fd, Object.keys(shape)));
}

/** Like readForm, but gives null for a bad post. For void actions that quietly ignore tampered forms. */
export function tryReadForm<S extends z.ZodRawShape>(fd: FormData, shape: S): z.output<z.ZodObject<S>> | null {
  const r = z.object(shape).safeParse(raw(fd, Object.keys(shape)));
  return r.success ? r.data : null;
}

/** One field, including ones with names built at run time (q_<id>, decision.<id>). Throws ZodError. */
export function readField<T extends z.ZodType>(fd: FormData, name: string, schema: T): z.output<T> {
  return schema.parse(raw(fd, [name])[name]);
}
