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
