"use client";
import { startTransition, useActionState, useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { useT } from "@/lib/i18n-client";
import { BOARD_LABEL, BOARDS, MAX_SCREEN_DEVICES, type Board } from "@/lib/screen-rules";
import { addScreenAction, newCodeAction, updateScreenAction, type ScreenForm } from "./actions";

type Values = { id: string; name: string; streamId: string | null; boards: Board[]; pollIds: string[]; until: string; maxDevices: number };
type Lists = { classes: { id: string; label: string }[]; polls: { id: string; label: string }[]; today: string };

function Fields({ v, classes, polls, today }: Lists & { v?: Values }) {
  const t = useT();
  const [boards, setBoards] = useState<Board[]>(v?.boards ?? ["voting"]);
  const id = v?.id ?? "new";
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label" htmlFor={`sn-${id}`}>{t("Name")}</label><input id={`sn-${id}`} name="name" required maxLength={60} defaultValue={v?.name} placeholder={t("For example: S3 A classroom")} className="input" /></div>
        <div><label className="label" htmlFor={`sc-${id}`}>{t("Class")}</label><select id={`sc-${id}`} name="streamId" defaultValue={v?.streamId ?? ""} className="input"><option value="">{t("Whole school")}</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
        <div><label className="label" htmlFor={`su-${id}`}>{t("Last day it works")}</label><input id={`su-${id}`} name="until" type="date" required min={today} defaultValue={v?.until} className="input" /></div>
        <div><label className="label" htmlFor={`sm-${id}`}>{t("Screens at a time")}</label><input id={`sm-${id}`} name="maxDevices" type="number" required min={1} max={MAX_SCREEN_DEVICES} defaultValue={v?.maxDevices ?? 2} className="input" /></div>
      </div>
      <fieldset><legend className="label">{t("What it shows")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{BOARDS.map((b) => <label key={b} className="flex items-center gap-2"><input type="checkbox" name="boards" value={b} checked={boards.includes(b)} onChange={(e) => setBoards((x) => (e.target.checked ? [...x, b] : x.filter((y) => y !== b)))} className="accent-brand-600" />{t(BOARD_LABEL[b])}</label>)}</div></fieldset>
      {boards.includes("voting") && polls.length > 0 && (
        <details className="text-sm" open={!!v?.pollIds.length || undefined}><summary className="cursor-pointer">{t("Only certain votes (optional)")}</summary>
          <p className="muted mt-1">{t("With none ticked it shows every open vote for students or the whole school. A vote for staff or parents shows only if you tick it here.")}</p>
          <div className="mt-2 space-y-1">{polls.map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="pollIds" value={p.id} defaultChecked={v?.pollIds.includes(p.id)} className="accent-brand-600" />{p.label}</label>)}</div></details>
      )}
    </div>
  );
}

function Code({ state, address }: { state: ScreenForm; address: string }) {
  const t = useT();
  if (state?.error) return <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (!state?.code) return null;
  return (
    <div role="status" className="mt-3 space-y-2 rounded-lg bg-brand-50 px-3 py-3 text-sm text-brand-700">
      <p>{state.ok} {t("Open this address on the screen and type the code. The code is shown only now.")}</p>
      <p className="font-mono" dir="ltr">{address}</p>
      <p className="flex flex-wrap items-center gap-3"><b className="font-mono text-2xl tracking-widest" dir="ltr" data-testid="screen-code">{state.code}</b><CopyButton text={state.code} label={t("Copy")} /></p>
    </div>
  );
}

export function AddScreen({ address, ...lists }: Lists & { address: string }) {
  const t = useT();
  const [state, run, pending] = useActionState<ScreenForm, FormData>(addScreenAction, null);
  return (
    <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
      <h2 className="h2">{t("Add a shared screen")}</h2>
      <Fields {...lists} />
      <Submit pending={pending}>{t("Make the code")}</Submit>
      <Code state={state} address={address} />
    </form>
  );
}
export function EditScreen({ v, ...lists }: Lists & { v: Values }) {
  const t = useT();
  return <ActionForm action={updateScreenAction} className="mt-3 space-y-3"><input type="hidden" name="id" value={v.id} /><Fields v={v} {...lists} /><Submit className="btn-secondary">{t("Save")}</Submit></ActionForm>;
}
export function NewCode({ id, address }: { id: string; address: string }) {
  const t = useT();
  const [state, run, pending] = useActionState<ScreenForm, FormData>(newCodeAction, null);
  return (
    <div><button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => { const fd = new FormData(); fd.set("id", id); startTransition(() => run(fd)); }}>{t("New code")}</button>
      <Code state={state} address={address} /></div>
  );
}
