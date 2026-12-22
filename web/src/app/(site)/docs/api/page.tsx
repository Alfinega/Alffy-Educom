import type { Metadata } from "next";
import Link from "next/link";
import { API_SCOPES } from "@/lib/api-scopes";
import { EXAMPLES, PACKAGE, SERVICES, messageFields, nestedMessages, type RefMethod } from "@/lib/rpc/reference";
import { REST_BASE, REST_ENDPOINTS, restFor } from "@/lib/rest/endpoints";

export const metadata: Metadata = { title: "API reference", description: "EDUCOM API reference: ConnectRPC (recommended) and REST, with authentication, errors, paging, generated clients and every method." };

const ORIGIN = "https://educom.alfinega.com";
const BASE = `${ORIGIN}/api/rpc`;
const LABELS: Record<string, string> = { StudentService: "Students", ResultService: "Results", FeeService: "Fees", AnnouncementService: "Announcements" };
const label = (svc: string) => LABELS[svc] ?? svc.replace(/Service$/, "");
const anchor = (svc: string, m: string) => `${label(svc)}-${m}`.toLowerCase();
const Pre = ({ children }: { children: string }) => <pre className="code mt-4 overflow-x-auto rounded-lg bg-[var(--s-code)] p-4 text-sm leading-6 text-[#d7e4dc]">{children}</pre>;
const C = ({ children }: { children: string }) => <code className="code">{children}</code>;

function curl(m: RefMethod) {
  const body = JSON.stringify(EXAMPLES[m.name] ?? {});
  return [
    `curl "${BASE}${m.path}" \\`,
    `  -H "Authorization: Bearer $EDUCOM_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${body}'`,
  ].join("\n");
}

function restCurl(m: RefMethod) {
  const e = restFor(m.name);
  if (!e) return "";
  const ex = (EXAMPLES[m.name] ?? {}) as Record<string, unknown>;
  const path = e.path.replace(/\{(\w+)\}/g, (_, k: string) => String(ex[k] ?? "…"));
  if (e.verb === "POST") return [
    `curl -X POST "${ORIGIN}${REST_BASE}${path}" \\`,
    `  -H "Authorization: Bearer $EDUCOM_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${JSON.stringify(ex)}'`,
  ].join("\n");
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(ex)) {
    if (k === "page" && v && typeof v === "object") for (const [pk, pv] of Object.entries(v)) qs.set(pk, String(pv));
    else if (!(e.params ?? []).includes(k) && typeof v === "string") qs.set(k, v);
  }
  const q = qs.toString().replaceAll("%E2%80%A6", "…");
  return [`curl "${ORIGIN}${REST_BASE}${path}${q ? `?${q}` : ""}" \\`, `  -H "Authorization: Bearer $EDUCOM_KEY"`].join("\n");
}

function FieldTable({ message, caption }: { message: string; caption: string }) {
  const rows = messageFields(message);
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="s-fields w-full text-left text-sm sm:min-w-[34rem]">
        <caption className="mb-2 text-left font-semibold">{caption} <span className="code s-muted font-normal">{message}</span></caption>
        {rows.length ? (
          <>
            <thead><tr className="border-b border-[var(--s-ink)]"><th className="py-1.5 pr-3 font-medium">Field (JSON)</th><th className="py-1.5 pr-3 font-medium">Type</th><th className="py-1.5 font-medium">Notes</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.name} className="border-b border-[var(--s-line)] align-top">
                <td className="code py-1.5 pr-3">{r.json}{r.optional ? <span className="s-muted"> (optional)</span> : ""}</td>
                <td className="s-muted py-1.5 pr-3">{r.type}</td><td className="s-muted py-1.5">{r.doc}</td>
              </tr>
            ))}</tbody>
          </>
        ) : <tbody><tr><td className="s-muted py-1.5">No fields. Send an empty object, <C>{"{}"}</C>.</td></tr></tbody>}
      </table>
    </div>
  );
}

const TS_CLIENT = `import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-node";
import { StudentService } from "./gen/educom/v1/educom_pb";

const transport = createConnectTransport({
  baseUrl: "${BASE}",
  httpVersion: "1.1",
  interceptors: [(next) => (req) => {
    req.header.set("Authorization", \`Bearer \${process.env.EDUCOM_KEY}\`);
    return next(req);
  }],
});

const students = createClient(StudentService, transport);
const { students: list, page } = await students.listStudents({ page: { limit: 20 } });`;

function Toc() {
  return (
    <>
        <ul className="space-y-1 text-sm">
          <li><a href="#start" className="font-semibold hover:text-[var(--s-link)]">Getting started</a></li>
          <li><a href="#clients" className="hover:text-[var(--s-link)]">Generated clients</a></li>
          <li><a href="#errors" className="hover:text-[var(--s-link)]">Errors and limits</a></li>
          <li><a href="#types" className="hover:text-[var(--s-link)]">Paging, money and dates</a></li>
          <li><a href="#rest" className="hover:text-[var(--s-link)]">REST API</a></li>
        </ul>
        {SERVICES.map((s) => (
          <div key={s.name} className="mt-5">
            <p className="text-sm font-semibold">{label(s.name)}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {s.methods.map((m) => <li key={m.name}><a href={`#${anchor(s.name, m.name)}`} className="code s-muted hover:text-[var(--s-link)]">{m.name}</a></li>)}
            </ul>
          </div>
        ))}
          </>
  );
}

export default function ApiReference() {
  const shared = new Set<string>();
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-5 pt-8 sm:pt-12 lg:grid-cols-[15rem_1fr] lg:gap-10">
      <div className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
        <details className="s-toc rounded-xl border border-[var(--s-line)] lg:hidden">
          <summary className="cursor-pointer select-none px-4 py-3 font-semibold">On this page</summary>
          <div className="border-t border-[var(--s-line)] px-4 pb-4 pt-3"><Toc /></div>
        </details>
        <nav aria-label="API sections" className="hidden lg:block"><Toc /></nav>
      </div>

      <div className="min-w-0">
        <h1 className="display text-[2.4rem] font-extrabold leading-tight sm:text-4xl">API reference</h1>
        <p className="s-muted mt-3 max-w-2xl text-lg leading-8">
          Version 1, built on <a href="https://connectrpc.com" className="font-medium text-[var(--s-link)] underline underline-offset-4">ConnectRPC</a>.
          Call it with plain HTTP and JSON, or generate a typed client from the <a href="/api/rpc/educom.proto" className="font-medium text-[var(--s-link)] underline underline-offset-4">educom.proto</a> file.
        </p>
        <div className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-2">
          <a href="#start" className="rounded-xl border-2 border-[var(--s-link)] p-4 hover:bg-[var(--s-wash)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--s-link)]">Recommended</p>
            <p className="mt-1 font-bold">ConnectRPC <span className="code s-muted text-sm font-normal">/api/rpc</span></p>
            <p className="s-muted mt-1 text-sm leading-6">Typed clients for web, Android, iOS and servers from one .proto file. New features land here first.</p>
          </a>
          <a href="#rest" className="rounded-xl border border-[var(--s-line)] p-4 hover:bg-[var(--s-wash)]">
            <p className="s-muted text-xs font-semibold uppercase tracking-wide">Also available</p>
            <p className="mt-1 font-bold">REST <span className="code s-muted text-sm font-normal">/api/v1</span></p>
            <p className="s-muted mt-1 text-sm leading-6">Plain GET and POST on resource URLs, with an OpenAPI file. Same keys, same data, same fields.</p>
          </a>
        </div>

        <section id="start" className="mt-12 scroll-mt-24">
          <h2 className="display text-2xl font-bold">Getting started</h2>
          <p className="mt-3 max-w-2xl leading-7">An Institution Admin makes a key under <b>Developer API</b> in EDUCOM (<Link href="/login" className="text-[var(--s-link)] underline underline-offset-4">sign in</Link>). Send it with every call as a Bearer token. Every method is an HTTP POST to the base URL plus <C>{`/${PACKAGE}.Service/Method`}</C>, with a JSON body:</p>
          <Pre>{curl(SERVICES[1].methods[0])}</Pre>
          <p className="mt-4 max-w-2xl leading-7">Read-only methods also answer HTTP GET, which caches well and is easy to try in a browser tool: put the JSON body, URL-encoded, in <C>message</C>, and add <C>encoding=json</C> and <C>connect=v1</C>.</p>
          <Pre>{`curl -G "${BASE}/${PACKAGE}.SchoolService/GetSchool" \\
  -H "Authorization: Bearer $EDUCOM_KEY" \\
  --data-urlencode "connect=v1" --data-urlencode "encoding=json" --data-urlencode "message={}"`}</Pre>
          <p className="mt-4 max-w-2xl leading-7">A key acts in one school, as the person who made it. It can only use its scopes, and only while that person still has the matching permission there.</p>
        </section>

        <section id="clients" className="mt-12 scroll-mt-24">
          <h2 className="display text-2xl font-bold">Generated clients</h2>
          <p className="mt-3 max-w-2xl leading-7">Download <a href="/api/rpc/educom.proto" className="text-[var(--s-link)] underline underline-offset-4">educom.proto</a> and generate a client with <a href="https://buf.build/docs" className="text-[var(--s-link)] underline underline-offset-4">Buf</a> for TypeScript, Go, Kotlin (Android), Swift (iOS) or Dart. The server speaks the Connect protocol and gRPC-Web, so use a Connect or gRPC-Web client. In TypeScript, with <C>@connectrpc/connect</C> and <C>@bufbuild/protoc-gen-es</C>:</p>
          <Pre>{TS_CLIENT}</Pre>
        </section>

        <section id="errors" className="mt-12 scroll-mt-24">
          <h2 className="display text-2xl font-bold">Errors and limits</h2>
          <p className="mt-3 max-w-2xl leading-7">Errors use the standard Connect codes. The JSON body carries a <C>code</C> and a <C>message</C>, and the <C>educom-error</C> response header gives a finer reason you can check in code:</p>
          <Pre>{`HTTP/1.1 403 Forbidden
educom-error: missing_scope

{ "code": "permission_denied", "message": "This key doesn't have the 'fees:read' scope." }`}</Pre>
          <table className="mt-5 w-full max-w-2xl text-left text-sm">
            <thead><tr className="border-b border-[var(--s-ink)]"><th className="py-1.5 pr-3 font-medium">Code (HTTP)</th><th className="py-1.5 font-medium">educom-error reasons</th></tr></thead>
            <tbody>{[
              ["unauthenticated (401)", "missing_api_key, invalid_api_key, expired_api_key, revoked_api_key"],
              ["permission_denied (403)", "missing_scope, owner_lacks_permission, owner_no_access, no_school, read_only, forbidden"],
              ["not_found (404)", "not_found"],
              ["invalid_argument (400)", "invalid_request: a field is missing or malformed"],
              ["failed_precondition (400)", "rejected: a school rule said no, for example a weekend date"],
              ["resource_exhausted (429)", "rate_limited: more than 120 calls a minute with one key"],
              ["resource_exhausted (429)", "daily_limit: the school's API plan allows so many calls a Kampala day (Free 5,000 unless EDUCOM changes it); see GET /api-plan"],
              ["internal (500)", "server_error: logged on our side"],
            ].map(([c, d]) => <tr key={c + d} className="border-b border-[var(--s-line)]"><td className="code py-2 pr-4 align-top font-semibold">{c}</td><td className="s-muted py-2">{d}</td></tr>)}</tbody>
          </table>
        </section>

        <section id="types" className="mt-12 scroll-mt-24">
          <h2 className="display text-2xl font-bold">Paging, money and dates</h2>
          <ul className="mt-3 max-w-2xl list-disc space-y-2 pl-5 leading-7">
            <li>Long lists take <C>{`page: { limit, offset }`}</C> (limit 1 to 100, default 50) and return <C>page</C> with <C>total</C> and <C>hasMore</C>.</li>
            <li>Money is in whole units of the school currency (UGX has no cents). It is a 64-bit integer, so JSON sends it as a string, for example <C>{`"amount": "450000"`}</C>.</li>
            <li>Dates are <C>YYYY-MM-DD</C> strings. Times are RFC 3339 timestamps in UTC.</li>
            <li>JSON field names are camelCase. The server also accepts the snake_case names from the .proto file.</li>
            <li>Fields marked optional are left out of JSON responses when they have no value. Every other field is always sent, even when it is 0, false or empty.</li>
          </ul>
        </section>

        <section id="rest" className="mt-12 scroll-mt-24">
          <h2 className="display text-2xl font-bold">REST API</h2>
          <p className="mt-3 max-w-2xl leading-7">
            If your tools expect REST, use <C>{`${ORIGIN}${REST_BASE}`}</C>. Each REST endpoint runs the ConnectRPC method beside it, so the keys, scopes, limits and
            JSON fields are the same, and the field tables below apply to both. We recommend ConnectRPC for new work, because it gives you typed clients and new methods arrive there first.
          </p>
          <ul className="mt-3 max-w-2xl list-disc space-y-2 pl-5 leading-7">
            <li>Send the key the same way: <C>Authorization: Bearer $EDUCOM_KEY</C> (or <C>x-api-key</C>).</li>
            <li>GET endpoints take the request fields as query parameters, for example <C>?classId=…&amp;limit=20&amp;offset=40</C>. POST endpoints take the request message as a JSON body.</li>
            <li>The answer is the ConnectRPC response message, with HTTP 200 (201 when something is created).</li>
            <li>Errors use plain HTTP statuses, with the <C>educom-error</C> reason as the code: <C>{`{ "error": { "code": "missing_scope", "message": "…" } }`}</C>. Invalid input is 400, a school rule saying no is 422, and the rest match the table above.</li>
            <li>An OpenAPI 3.1 file for code generators and tools like Postman is at <a href={`${REST_BASE}/openapi.json`} className="code text-[var(--s-link)] underline underline-offset-4">{`${REST_BASE}/openapi.json`}</a>.</li>
          </ul>
          <Pre>{`curl "${ORIGIN}${REST_BASE}/students?status=active&limit=20" \\
  -H "Authorization: Bearer $EDUCOM_KEY"`}</Pre>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm sm:min-w-[34rem]">
              <thead><tr className="border-b border-[var(--s-ink)]"><th className="py-1.5 pr-3 font-medium">REST endpoint</th><th className="py-1.5 pr-3 font-medium">Runs ConnectRPC method</th><th className="py-1.5 font-medium">Scope</th></tr></thead>
              <tbody>{REST_ENDPOINTS.map((e) => {
                const [svc, m] = e.rpc.split("/");
                const ref = SERVICES.find((x) => x.name === svc)?.methods.find((x) => x.name === m);
                return (
                  <tr key={`${e.verb} ${e.path}`} className="border-b border-[var(--s-line)]">
                    <td className="code py-2 pr-4"><span className="font-semibold">{e.verb}</span> {REST_BASE}{e.path}</td>
                    <td className="py-2 pr-4"><a href={`#${anchor(svc, m)}`} className="code text-[var(--s-link)] underline underline-offset-4">{m}</a></td>
                    <td className="code s-muted py-2">{ref?.scope}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </section>

        {SERVICES.map((s) => (
          <section key={s.name} className="mt-16">
            <h2 className="display border-b-2 border-[var(--s-ink)] pb-2 text-3xl font-bold">{label(s.name)}</h2>
            <p className="s-muted mt-3 max-w-2xl leading-7">{s.doc}</p>
            {s.methods.map((m) => {
              const extra = [...nestedMessages(m.input), ...nestedMessages(m.output)].filter((x, i, a) => a.indexOf(x) === i && !["Timestamp"].includes(x) && !shared.has(x));
              extra.forEach((x) => shared.add(x));
              return (
                <article key={m.name} id={anchor(s.name, m.name)} className="scroll-mt-24 border-b border-[var(--s-line)] py-10">
                  <h3 className="text-2xl font-bold"><span className="code" style={{ fontSize: "inherit" }}>{m.name}</span></h3>
                  <p className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`code rounded px-1.5 py-0.5 text-xs font-semibold ${m.readOnly ? "bg-[var(--s-wash)] text-[var(--s-link)]" : "bg-[var(--s-warn-bg)] text-[var(--s-warn-ink)]"}`}>{m.readOnly ? "POST or GET" : "POST"}</span>
                    <code className="code break-all">/api/rpc{m.path}</code>
                  </p>
                  {restFor(m.name) && (
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span className="s-muted">REST:</span>
                      <span className="code rounded bg-[var(--s-line)] px-1.5 py-0.5 text-xs font-semibold">{restFor(m.name)!.verb}</span>
                      <code className="code break-all">{REST_BASE}{restFor(m.name)!.path}</code>
                    </p>
                  )}
                  <p className="mt-3 max-w-2xl leading-7">{m.doc}</p>
                  <p className="s-muted mt-2 text-sm">Scope: <code className="code text-[var(--s-ink)]">{m.scope}</code> ({API_SCOPES[m.scope].label.toLowerCase()})</p>
                  <FieldTable message={m.input} caption="Request" />
                  <FieldTable message={m.output} caption="Response" />
                  {extra.map((x) => <FieldTable key={x} message={x} caption="Where" />)}
                  <Pre>{curl(m)}</Pre>
                  {restFor(m.name) && (
                    <details className="mt-3">
                      <summary className="s-muted cursor-pointer text-sm">Same call with REST</summary>
                      <Pre>{restCurl(m)}</Pre>
                    </details>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
