import type { Metadata } from "next";
import Link from "next/link";
import { API_SCOPES } from "@/lib/api-scopes";
import { OPERATIONS, TAGS, openApiDocument, opId, type Op } from "@/lib/api/openapi";

export const metadata: Metadata = { title: "API reference", description: "EDUCOM REST API reference: authentication, errors, pagination and every endpoint." };

const BASE = "https://educom.alfinega.com";
type S = { type?: string | string[]; $ref?: string; properties?: Record<string, S>; required?: string[]; items?: S; enum?: string[]; description?: string; format?: string };
const SCHEMAS = openApiDocument(BASE).components.schemas as Record<string, S>;
const resolve = (x: S): S => (x.$ref ? SCHEMAS[x.$ref.split("/").pop()!] : x);
const typeName = (x: S): string => {
  if (x.$ref) return x.$ref.split("/").pop()!;
  const t = Array.isArray(x.type) ? x.type.filter((y) => y !== "null").join(" or ") + (x.type.includes("null") ? ", can be null" : "") : x.type ?? "";
  if (x.type === "array" && x.items) return `array of ${typeName(x.items)}`;
  if (x.enum) return `one of ${x.enum.join(", ")}`;
  return x.format ? `${t} (${x.format})` : t;
};

/** Flattens an object schema into rows, one level of nesting shown as parent.child. */
function fields(schema: S, prefix = ""): { name: string; type: string; desc: string; required: boolean }[] {
  const x = resolve(schema);
  return Object.entries(x.properties ?? {}).flatMap(([k, v]) => {
    const r = resolve(v);
    const row = { name: prefix + k, type: typeName(v), desc: v.description ?? "", required: (x.required ?? []).includes(k) };
    const inner = r.type === "object" || (Array.isArray(r.type) && r.type.includes("object")) ? fields(r, `${prefix}${k}.`) : r.type === "array" && r.items && resolve(r.items).properties && !r.items.$ref ? fields(resolve(r.items), `${prefix}${k}[].`) : [];
    return [row, ...inner];
  });
}

function responseSchema(o: Op): S | null {
  const ok = (o.responses["200"] ?? o.responses["201"]) as { content?: Record<string, { schema: S }> } | undefined;
  return ok?.content?.["application/json"].schema ?? null;
}

function curl(o: Op) {
  const req = o.parameters?.filter((p) => p.required && p.in === "query").map((p) => `${p.name}=…`).join("&");
  const path = o.path.replace("{id}", "…") + (req ? `?${req}` : "");
  const lines = [`curl${o.method === "post" ? " -X POST" : ""} "${BASE}/api/v1${path}" \\`, `  -H "Authorization: Bearer $EDUCOM_KEY"`];
  if (o.example) {
    lines[1] += " \\";
    lines.push(`  -H "Content-Type: application/json" \\`, `  -d '${JSON.stringify(o.example)}'`);
  }
  return lines.join("\n");
}

const Method = ({ m }: { m: string }) => (
  <span className={`code rounded px-1.5 py-0.5 text-xs font-semibold uppercase ${m === "get" ? "bg-[var(--s-wash)] text-[var(--s-green-deep)]" : "bg-[#fdf0c4] text-[#6b4f00]"}`}>{m}</span>
);

function FieldTable({ rows, caption }: { rows: ReturnType<typeof fields>; caption: string }) {
  if (!rows.length) return null;
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="mb-2 text-left font-semibold">{caption}</caption>
        <thead><tr className="border-b border-[var(--s-ink)]"><th className="py-1.5 pr-3 font-medium">Field</th><th className="py-1.5 pr-3 font-medium">Type</th><th className="py-1.5 font-medium">Notes</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name} className="border-b border-[var(--s-line)] align-top">
            <td className="code py-1.5 pr-3">{r.name}{r.required ? "" : <span className="s-muted"> (optional)</span>}</td>
            <td className="s-muted py-1.5 pr-3">{r.type}</td><td className="s-muted py-1.5">{r.desc}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function ApiReference() {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-12 lg:grid-cols-[15rem_1fr]">
      <nav aria-label="API sections" className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:self-start lg:overflow-y-auto">
        <ul className="space-y-1 text-sm">
          <li><a href="#start" className="font-semibold hover:text-[var(--s-green)]">Getting started</a></li>
          <li><a href="#errors" className="hover:text-[var(--s-green)]">Errors and limits</a></li>
          <li><a href="#paging" className="hover:text-[var(--s-green)]">Pagination</a></li>
        </ul>
        {TAGS.map((t) => (
          <div key={t} className="mt-5">
            <p className="text-sm font-semibold">{t}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {OPERATIONS.filter((o) => o.tag === t).map((o) => <li key={opId(o)}><a href={`#${opId(o)}`} className="s-muted hover:text-[var(--s-green)]">{o.summary}</a></li>)}
            </ul>
          </div>
        ))}
      </nav>

      <div className="min-w-0">
        <h1 className="display text-4xl font-extrabold leading-tight">API reference</h1>
        <p className="s-muted mt-3 max-w-2xl text-lg leading-8">Version 1. JSON over HTTPS. The same description is available as an <a href="/api/v1/openapi.json" className="font-medium text-[var(--s-green)] underline underline-offset-4">OpenAPI 3.1 file</a> for Postman, Insomnia or a code generator.</p>

        <section id="start" className="mt-12 scroll-mt-6">
          <h2 className="display text-2xl font-bold">Getting started</h2>
          <p className="mt-3 max-w-2xl leading-7">An Institution Admin makes a key under <b>Developer API</b> in EDUCOM (<Link href="/login" className="text-[var(--s-green)] underline underline-offset-4">sign in</Link>). Send it with every request, either as a Bearer token or in an <code className="code">x-api-key</code> header. The base URL is:</p>
          <pre className="code mt-4 overflow-x-auto rounded-lg bg-[var(--s-ink)] p-4 text-[#d7e4dc]">{`${BASE}/api/v1`}</pre>
          <p className="mt-4 max-w-2xl leading-7">A key acts in one school, as the person who made it. It can only use its scopes, and only while that person still has the matching permission. Amounts are whole units of the school currency (UGX has no cents). Dates are <code className="code">YYYY-MM-DD</code>, times are ISO 8601 in UTC.</p>
        </section>

        <section id="errors" className="mt-12 scroll-mt-6">
          <h2 className="display text-2xl font-bold">Errors and limits</h2>
          <p className="mt-3 max-w-2xl leading-7">Errors always look like this, with a stable <code className="code">code</code> you can check:</p>
          <pre className="code mt-4 overflow-x-auto rounded-lg bg-[var(--s-ink)] p-4 text-[#d7e4dc]">{`{ "error": { "code": "missing_scope", "message": "This key doesn't have the 'fees:read' scope." } }`}</pre>
          <table className="mt-5 w-full max-w-2xl text-left text-sm">
            <tbody>{[
              ["401", "missing_api_key, invalid_api_key, expired_api_key, revoked_api_key"],
              ["403", "missing_scope, owner_lacks_permission, owner_no_access, read_only, forbidden"],
              ["404", "not_found"],
              ["422", "invalid_request (a parameter or the body), rejected (a school rule, e.g. a weekend date)"],
              ["429", "rate_limited: more than 120 requests a minute for one key"],
            ].map(([c, d]) => <tr key={c} className="border-b border-[var(--s-line)]"><td className="code py-2 pr-4 align-top font-semibold">{c}</td><td className="s-muted py-2">{d}</td></tr>)}</tbody>
          </table>
        </section>

        <section id="paging" className="mt-12 scroll-mt-6">
          <h2 className="display text-2xl font-bold">Pagination</h2>
          <p className="mt-3 max-w-2xl leading-7">Long lists take <code className="code">limit</code> (1 to 100, default 50) and <code className="code">offset</code>, and return a <code className="code">pagination</code> object with <code className="code">total</code> and <code className="code">hasMore</code>.</p>
        </section>

        {TAGS.map((t) => (
          <section key={t} className="mt-16">
            <h2 className="display border-b-2 border-[var(--s-ink)] pb-2 text-3xl font-bold">{t}</h2>
            {OPERATIONS.filter((o) => o.tag === t).map((o) => {
              const res = responseSchema(o);
              const data = res ? resolve(res).properties?.data : undefined;
              const item = data ? (resolve(data).type === "array" ? data.items! : data) : null;
              return (
                <article key={opId(o)} id={opId(o)} className="scroll-mt-6 border-b border-[var(--s-line)] py-10">
                  <h3 className="display text-xl font-bold">{o.summary}</h3>
                  <p className="mt-2 flex flex-wrap items-center gap-2"><Method m={o.method} /><code className="code">/api/v1{o.path}</code></p>
                  <p className="mt-3 max-w-2xl leading-7">{o.description}</p>
                  <p className="s-muted mt-2 text-sm">Scope: <code className="code text-[var(--s-ink)]">{o.scope}</code> ({API_SCOPES[o.scope].label.toLowerCase()})</p>
                  {o.parameters?.length ? (
                    <div className="mt-5 overflow-x-auto">
                      <table className="w-full min-w-[34rem] text-left text-sm">
                        <caption className="mb-2 text-left font-semibold">Parameters</caption>
                        <tbody>{o.parameters.map((p) => (
                          <tr key={p.name} className="border-b border-[var(--s-line)]">
                            <td className="code py-1.5 pr-3">{p.name}{p.required ? <span className="text-[#9a3412]"> required</span> : ""}</td>
                            <td className="s-muted py-1.5 pr-3">{p.in}, {typeName(p.schema)}</td><td className="s-muted py-1.5">{p.description}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  ) : null}
                  {o.requestBody && <FieldTable rows={fields(o.requestBody as S)} caption="Request body" />}
                  {item && <FieldTable rows={fields(item)} caption={`Returns${resolve(data!).type === "array" ? " a list of" : ""} ${typeName(item)}`} />}
                  <pre className="code mt-5 overflow-x-auto rounded-lg bg-[var(--s-ink)] p-4 text-[#d7e4dc]">{curl(o)}</pre>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
