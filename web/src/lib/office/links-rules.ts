/* Linking a person's own Google Drive and GitHub to Office (C-EDU-131). Pure rules: who may link, what a repository path may
   look like, which formats go where. Unit-tested without a database or a network. */
import type { FileKind } from "../workspace-rules";

export const PROVIDERS = ["google", "github"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAME: Record<Provider, string> = { google: "Google Drive", github: "GitHub" };
export const isProvider = (v: unknown): v is Provider => PROVIDERS.includes(v as Provider);

/** Which people at a school may link each service. Staff may, students may not, until the school says otherwise (D-EDU-171). */
export type LinkSettings = Record<Provider, { staff: boolean; students: boolean }>;
export const LINK_DEFAULT: LinkSettings = { google: { staff: true, students: false }, github: { staff: true, students: false } };
export function cleanLinkSettings(v: unknown): LinkSettings {
  const o = (v ?? {}) as Partial<Record<Provider, Partial<LinkSettings[Provider]>>>;
  const one = (p: Provider) => ({ staff: o[p]?.staff ?? LINK_DEFAULT[p].staff, students: o[p]?.students ?? LINK_DEFAULT[p].students });
  return { google: one("google"), github: one("github") };
}

/** Google and GitHub both ask for people to be at least 13. */
export const LINK_MIN_AGE = 13;

/** Why this person can't link or use the service now, or null when they can. Checks run from the widest switch inwards. */
export function linkRefusal(v: { provider: Provider; configured: boolean; settings: LinkSettings; audience: "staff" | "student" | null; age?: number | null; crossBorderRefused?: boolean; support?: boolean }): string | null {
  const name = PROVIDER_NAME[v.provider];
  if (!v.configured) return `${name} linking isn't switched on for EDUCOM yet.`;
  if (v.support) return "Accounts can't be linked or used during a support session.";
  if (!v.audience) return "The office suite is for staff and students.";
  if (!v.settings[v.provider][v.audience === "staff" ? "staff" : "students"]) return `Your school hasn't turned on ${name} linking for ${v.audience === "staff" ? "staff" : "students"}.`;
  if (v.audience === "student") {
    if (v.age == null) return "Linking needs your date of birth on your school record. Ask the school office to add it.";
    if (v.age < LINK_MIN_AGE) return `${name} accounts are for people aged ${LINK_MIN_AGE} and over.`;
    if (v.crossBorderRefused) return "Your records can't be sent to services outside Uganda, so linking isn't available to you. Your parent or the school can change this.";
  }
  return null;
}

/** The formats each kind of file is saved in; the first is offered first. Code is saved as a plain page or script, not EDUCOM's sandbox. */
export function saveFormats(provider: Provider, kind: FileKind, content: unknown): string[] {
  if (kind === "doc") return provider === "github" ? ["md", "docx"] : ["docx", "md"];
  if (kind === "sheet") return ["xlsx"];
  if (kind === "slides") return ["pptx", "md"];
  if (kind === "design") return ["svg"];
  return [(content as { lang?: string })?.lang === "js" ? "js" : "html"];
}

export const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
export const repoOk = (r: string) => REPO.test(r) && !/\/\.{1,2}$/.test(r);
/** A folder or file path inside a repository, tidied; null when it can't be one. */
export function cleanPath(raw: string): string | null {
  const parts = raw.trim().replace(/\\/g, "/").split("/").map((x) => x.trim()).filter(Boolean);
  if (parts.some((x) => x === "." || x === ".." || x.toLowerCase() === ".git" || x.length > 200 || /[\u0000-\u001f\u007f]/.test(x)) || parts.join("/").length > 800) return null;
  return parts.join("/");
}
/** Saving here could change how a repository builds or deploys, so EDUCOM never does. */
export const protectedPath = (p: string) => /^\.github(\/|$)/i.test(p);

/** Google's own documents have no file; they come out as Office files. */
export const GOOGLE_EXPORT: Record<string, { ext: string; mime: string }> = {
  "application/vnd.google-apps.document": { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  "application/vnd.google-apps.spreadsheet": { ext: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  "application/vnd.google-apps.presentation": { ext: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};
const EXT_OF_MIME: Record<string, string> = { "text/plain": "txt", "text/markdown": "md", "text/html": "html", "text/css": "css", "text/javascript": "js", "application/javascript": "js", ...Object.fromEntries(Object.values(GOOGLE_EXPORT).map((x) => [x.mime, x.ext])) };
/** A Drive file's name with an ending EDUCOM can go by: Drive names often have none. */
export function driveName(name: string, mime: string): string {
  const ext = GOOGLE_EXPORT[mime]?.ext ?? EXT_OF_MIME[mime];
  return ext && !new RegExp(`\\.${ext}$`, "i").test(name) ? `${name}.${ext}` : name;
}
/** What Google's file picker lists. */
export const PICKER_TYPES = [...Object.keys(GOOGLE_EXPORT), ...Object.values(GOOGLE_EXPORT).map((x) => x.mime), "text/plain", "text/markdown", "text/html", "text/css", "text/javascript"].join(",");
/** The Google project number, which the picker needs, is the first part of the client ID. */
export const googleAppId = (clientId: string) => /^(\d+)-/.exec(clientId)?.[1] ?? "";
