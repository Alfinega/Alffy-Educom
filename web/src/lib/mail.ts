import "server-only";
import { isPlaceholderEmail } from "./student-login-rules";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Real email over SMTP (SMTP2GO). Settings live only in Vercel env vars:
 * SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM (sender) and CONTACT_TO (team inbox).
 * Without them, sending is skipped and logged, so local dev and tests never send mail.
 */
let transport: Transporter | null = null;

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM);
}

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465 || port === 8465 || port === 443,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

export type Mail = { to: string; subject: string; text: string; html: string; replyTo?: string; fromName?: string; attachments?: { filename: string; content: Buffer; contentType?: string }[] };

/** Sends one email. Never throws: returns whether it went, so a form still succeeds if mail is down. */
export async function sendMail(m: Mail): Promise<{ ok: boolean; error?: string }> {
  // Students without an email have a placeholder address that can't receive mail (C-EDU-052).
  // A "to" may hold several addresses separated by commas.
  const to = m.to.split(",").map((x) => x.trim()).filter((x) => x && !isPlaceholderEmail(x));
  if (!to.length) return { ok: false, error: "no address" };
  m = { ...m, to: to.join(", ") };
  if (!mailConfigured()) {
    console.warn(`[mail] SMTP not configured; skipped "${m.subject}"`);
    return { ok: false, error: "not configured" };
  }
  try {
    const { fromName, ...rest } = m;
    const name = (fromName || "EDUCOM").replace(/["<>\r\n]/g, "").trim() || "EDUCOM";
    await getTransport().sendMail({ ...rest, from: `"${name}" <${process.env.SMTP_FROM}>` });
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`[mail] failed to send "${m.subject}": ${error}`);
    return { ok: false, error };
  }
}

export const teamInbox = () => process.env.CONTACT_TO || process.env.SMTP_FROM || "";

export const escapeHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Wraps paragraphs in a plain, branded email layout that renders in every mail app. */
export function emailLayout(title: string, paragraphs: string[], footer = "EDUCOM by Alfinega · educom.alfinega.com", brand: { colour?: string; name?: string; dir?: "ltr" | "rtl" } = {}) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.6">${p}</p>`).join("");
  return `<!doctype html><html dir="${brand.dir === "rtl" ? "rtl" : "ltr"}"><body style="margin:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${/^#[0-9a-f]{6}$/i.test(brand.colour ?? "") ? brand.colour : "#0b1f3a"};color:#ffffff;padding:20px 28px;font-size:20px;font-weight:700">${escapeHtml(brand.name ?? "EDUCOM")}</td></tr>
<tr><td style="padding:28px 28px 12px"><h1 style="margin:0 0 18px;font-size:20px">${title}</h1>${body}</td></tr>
<tr><td style="padding:16px 28px 24px;color:#6b7280;font-size:12px;border-top:1px solid #eef0f3">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Turns a row of label/value pairs into a simple table for team notifications. */
export function fieldsTable(rows: [string, string | number | null | undefined][]) {
  const tr = rows
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(String(v))}</td></tr>`)
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px">${tr}</table>`;
}
