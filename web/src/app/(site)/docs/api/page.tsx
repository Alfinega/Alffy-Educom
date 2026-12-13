import type { Metadata } from "next";
import Link from "next/link";
import { API_SCOPES } from "@/lib/api-scopes";
import { EXAMPLES, PACKAGE, SERVICES, messageFields, nestedMessages, type RefMethod } from "@/lib/rpc/reference";

export const metadata: Metadata = { title: "API reference", description: "EDUCOM ConnectRPC API reference: authentication, errors, paging, generated clients and every method." };

const BASE = "https://educom.alfinega.com/api/rpc";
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
              ["internal (500)", "server_error: logged on our side"],
            ].map(([c, d]) => <tr key={c} className="border-b border-[var(--s-line)]"><td className="code py-2 pr-4 align-top font-semibold">{c}</td><td className="s-muted py-2">{d}</td></tr>)}</tbody>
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
                  <p className="mt-3 max-w-2xl leading-7">{m.doc}</p>
                  <p className="s-muted mt-2 text-sm">Scope: <code className="code text-[var(--s-ink)]">{m.scope}</code> ({API_SCOPES[m.scope].label.toLowerCase()})</p>
                  <FieldTable message={m.input} caption="Request" />
                  <FieldTable message={m.output} caption="Response" />
                  {extra.map((x) => <FieldTable key={x} message={x} caption="Where" />)}
                  <Pre>{curl(m)}</Pre>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
