"use client";
import { useState, useTransition } from "react";
import { BLOCK_TYPES, CARDS_MAX, type Block, type BlockType } from "@/lib/site-rules";
import { saveSitePage } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* The page editor (C-EDU-086): blocks in order, each with its own fields. Saves are version-checked. */

const LABEL: Record<BlockType, string> = { hero: "Banner", text: "Text", cards: "Row of cards", button: "Button", contact: "Contact details", divider: "Line" };
const fresh = (t: BlockType): Block => t === "hero" ? { type: t, title: "Heading", subtitle: "", buttonLabel: "", buttonLink: "" }
  : t === "text" ? { type: t, markdown: "" } : t === "cards" ? { type: t, cards: [{ title: "Title", text: "" }] } : t === "button" ? { type: t, label: "Find out more", link: "contact" } : { type: t } as Block;

export function PageEditor(p: { id: string; title: string; slug: string; blocks: Block[]; inMenu: boolean; version: number; isHome: boolean; previewHref: string }) {
  const t = useT();
  const [title, setTitle] = useState(p.title);
  const [slug, setSlug] = useState(p.slug);
  const [inMenu, setInMenu] = useState(p.inMenu);
  const [blocks, setBlocks] = useState<Block[]>(p.blocks);
  const [version, setVersion] = useState(p.version);
  const [msg, setMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState<BlockType>("text");
  const touch = () => setDirty(true);
  const set = (i: number, b: Block) => { setBlocks((xs) => xs.map((x, j) => (j === i ? b : x))); touch(); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= blocks.length) return; setBlocks((xs) => { const ys = [...xs]; [ys[i], ys[j]] = [ys[j], ys[i]]; return ys; }); touch(); };
  const remove = (i: number) => { setBlocks((xs) => xs.filter((_, j) => j !== i)); touch(); };
  const save = () => start(async () => {
    const r = await saveSitePage(p.id, { title, slug, blocks, inMenu }, version);
    if (r?.version) { setVersion(r.version); setDirty(false); }
    setMsg(r?.error ?? r?.ok ?? null);
  });
  const field = (label: string, value: string, on: (v: string) => void, opts: { area?: boolean; ph?: string } = {}) => (
    <label className="block text-sm">{label}{opts.area ? <textarea className="input font-mono" rows={6} value={value} placeholder={opts.ph} onChange={(e) => on(e.target.value)} /> : <input className="input" value={value} placeholder={opts.ph} onChange={(e) => on(e.target.value)} />}</label>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">{t("Title")}<input className="input text-lg font-semibold" value={title} onChange={(e) => { setTitle(e.target.value); touch(); }} /></label>
        <label className="text-sm">{t("Address")}<input className="input font-mono" value={slug} disabled={p.isHome} onChange={(e) => { setSlug(e.target.value); touch(); }} /></label>
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={inMenu} onChange={(e) => { setInMenu(e.target.checked); touch(); }} />{t("In the menu")}</label>
        <button type="button" className="btn" disabled={pending} onClick={save} data-testid="save">{pending ? t("Saving…") : dirty ? t("Save") : t("Saved")}</button>
        <a className="btn-secondary" href={p.previewHref} target="_blank" rel="noopener">{t("See it")}</a>
        <span className="muted text-sm" role="status">{msg ?? fill(t("Version %s"), version)}</span>
      </div>
      <ol className="space-y-3" data-testid="blocks">
        {blocks.map((b, i) => (
          <li key={i} className="card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><b>{i + 1}. {LABEL[b.type]}</b>
              <span className="flex gap-1"><button type="button" className="btn-secondary btn-sm" onClick={() => move(i, -1)}>{t("Up")}</button><button type="button" className="btn-secondary btn-sm" onClick={() => move(i, 1)}>{t("Down")}</button><button type="button" className="btn-secondary btn-sm" onClick={() => remove(i)}>{t("Remove")}</button></span></div>
            {b.type === "hero" && <div className="grid gap-2 sm:grid-cols-2">{field("Heading", b.title, (v) => set(i, { ...b, title: v }))}{field("Sub-heading", b.subtitle, (v) => set(i, { ...b, subtitle: v }))}{field("Button words", b.buttonLabel, (v) => set(i, { ...b, buttonLabel: v }))}{field("Button link", b.buttonLink, (v) => set(i, { ...b, buttonLink: v }), { ph: "admissions or https://…" })}</div>}
            {b.type === "text" && field("Text (## heading, **bold**, - list, [link](https://…))", b.markdown, (v) => set(i, { ...b, markdown: v }), { area: true })}
            {b.type === "cards" && <div className="space-y-2">{b.cards.map((c, k) => <div key={k} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">{field("Card title", c.title, (v) => set(i, { ...b, cards: b.cards.map((x, n) => (n === k ? { ...x, title: v } : x)) }))}{field("Card text", c.text, (v) => set(i, { ...b, cards: b.cards.map((x, n) => (n === k ? { ...x, text: v } : x)) }))}<button type="button" className="btn-secondary btn-sm self-end" onClick={() => set(i, { ...b, cards: b.cards.filter((_, n) => n !== k) })}>{t("Remove")}</button></div>)}
              {b.cards.length < CARDS_MAX && <button type="button" className="btn-secondary btn-sm" onClick={() => set(i, { ...b, cards: [...b.cards, { title: "", text: "" }] })}>{t("Add card")}</button>}</div>}
            {b.type === "button" && <div className="grid gap-2 sm:grid-cols-2">{field("Words", b.label, (v) => set(i, { ...b, label: v }))}{field("Link", b.link, (v) => set(i, { ...b, link: v }), { ph: "admissions or https://…" })}</div>}
            {b.type === "contact" && <p className="muted text-sm">{t("Shows the school's address, phone and email from Settings.")}</p>}
          </li>
        ))}
      </ol>
      <div className="flex items-end gap-2"><label className="text-sm">{t("Add a block")}<select className="input" value={adding} onChange={(e) => setAdding(e.target.value as BlockType)}>{BLOCK_TYPES.map((t) => <option key={t} value={t}>{LABEL[t]}</option>)}</select></label>
        <button type="button" className="btn-secondary" onClick={() => { setBlocks((xs) => [...xs, fresh(adding)]); touch(); }}>{t("Add")}</button></div>
    </div>
  );
}
