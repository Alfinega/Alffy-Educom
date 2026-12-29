"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n-client";
import { PICKER_TYPES } from "@/lib/office/links-rules";
import type { Source } from "@/lib/office/links";
import { openLinked, pickerKeys } from "./actions";

/** Opens a linked file and says what was left out. A workbook's other sheets can be opened from the same place. */
function useOpen() {
  const t = useT();
  const [pending, start] = useTransition();
  const [src, setSrc] = useState<Source | null>(null);
  const [r, setR] = useState<Awaited<ReturnType<typeof openLinked>> | null>(null);
  const open = (s: Source, sheet?: string) => start(async () => { setSrc(s); setR(null); setR(await openLinked(s, sheet)); });
  const others = r?.sheets?.filter((x) => x !== r.sheet) ?? [];
  const result = (
    <>
      {r?.error && <p role="alert" className="text-sm text-red-700">{r.error}</p>}
      {r?.id && (
        <div role="status" className="space-y-2 rounded border border-stone-300 bg-stone-50 p-3 text-sm"><p className="font-semibold">{t("Opened as a new Office file.")}</p>
          {!!r.notes?.length && <ul className="list-disc space-y-1 ps-5">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          <Link href={`/workspace/${r.id}`} className="btn inline-block">{t("Go to the file")}</Link>
          {src && others.length > 0 && <div className="flex flex-wrap items-center gap-2"><span>{t("Other sheets in this workbook:")}</span>{others.map((x) => <button key={x} type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => open(src, x)}>{x}</button>)}</div>}
        </div>
      )}
    </>
  );
  return { open, pending, setR, result };
}

/* Only the parts of Google's picker that are used here. */
type Picker = { setVisible(v: boolean): void };
type View = { setMode(m: unknown): View; setIncludeFolders(v: boolean): View; setMimeTypes(m: string): View };
type Builder = { addView(v: View): Builder; setOAuthToken(t: string): Builder; setDeveloperKey(k: string): Builder; setAppId(a: string): Builder; setOrigin(o: string): Builder; setCallback(f: (d: { action: string; docs?: { id: string }[] }) => void): Builder; build(): Picker };
type G = { gapi?: { load(n: string, o: { callback(): void; onerror(): void }): void }; google?: { picker: { PickerBuilder: new () => Builder; DocsView: new (id?: unknown) => View; ViewId: { DOCS: unknown }; DocsViewMode: { LIST: unknown }; Action: { PICKED: string } } } };

/** Google's script is fetched only when someone presses the button. */
async function loadPicker(): Promise<NonNullable<G["google"]>["picker"]> {
  const w = window as unknown as G;
  if (!w.gapi) await new Promise<void>((ok, no) => { const s = document.createElement("script"); s.src = "https://apis.google.com/js/api.js"; s.async = true; s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error("script")); }; document.head.append(s); });
  if (!w.google?.picker) await new Promise<void>((ok, no) => w.gapi!.load("picker", { callback: () => ok(), onerror: () => no(new Error("picker")) }));
  return w.google!.picker;
}

export function DrivePicker() {
  const t = useT(), { open, pending, setR, result } = useOpen();
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    setBusy(true); setR(null);
    try {
      const [k, p] = await Promise.all([pickerKeys(), loadPicker()]);
      if (!k.token || !k.key || !k.appId) { setR({ error: k.error ?? t("Google's file list didn't open. Check your connection and try again.") }); return; }
      const view = new p.DocsView(p.ViewId.DOCS).setMode(p.DocsViewMode.LIST).setIncludeFolders(true).setMimeTypes(PICKER_TYPES);
      new p.PickerBuilder().addView(view).setOAuthToken(k.token).setDeveloperKey(k.key).setAppId(k.appId).setOrigin(window.location.origin)
        .setCallback((d) => { const id = d.docs?.[0]?.id; if (d.action === p.Action.PICKED && id) open({ provider: "google", id }); }).build().setVisible(true);
    } catch { setR({ error: t("Google's file list didn't open. Check your connection and try again.") }); } finally { setBusy(false); }
  };
  return <div className="space-y-2"><button type="button" className="btn" disabled={busy || pending} onClick={() => void pick()}>{pending ? t("Opening…") : t("Pick a file from Google Drive")}</button>{result}</div>;
}

export function OpenRepoFile({ repo, path }: { repo: string; path: string }) {
  const t = useT(), { open, pending, result } = useOpen();
  return <div className="space-y-2"><button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => open({ provider: "github", repo, path })}>{pending ? t("Opening…") : t("Open in Office")}</button>{result}</div>;
}
