"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { closeSlip, createSlip } from "./actions";

export function SlipForm({ classes, events, allowWhole, today }: { classes: { id: string; label: string }[]; events: { id: string; label: string }[]; allowWhole: boolean; today: string }) {
  return (
    <ActionForm action={createSlip} resetOnSuccess className="card grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><label className="label" htmlFor="sl-title">Title</label><input id="sl-title" name="title" className="input" placeholder="Trip to the Uganda Museum" /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="sl-details">What parents are agreeing to</label><textarea id="sl-details" name="details" rows={4} className="input" placeholder="Where, when, how they travel, who goes with them, what to bring." /></div>
      <div><label className="label" htmlFor="sl-class">For</label><select id="sl-class" name="streamId" className="input">{allowWhole && <option value="">The whole school</option>}{classes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
      <div><label className="label" htmlFor="sl-event">Event (optional)</label><select id="sl-event" name="eventId" className="input"><option value="">None</option>{events.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select></div>
      <div><label className="label" htmlFor="sl-cost">Cost (optional)</label><input id="sl-cost" name="cost" className="input" placeholder="USh 20,000, paid at the office" /></div>
      <div><label className="label" htmlFor="sl-due">Last day to answer</label><input id="sl-due" name="dueOn" type="date" min={today} className="input" /></div>
      <div className="sm:col-span-2"><Submit>Send to parents</Submit></div>
    </ActionForm>
  );
}

export function CloseSlip({ id }: { id: string }) {
  return <ActionForm action={closeSlip}><input type="hidden" name="id" value={id} /><Submit className="btn-secondary btn-sm">Close now</Submit></ActionForm>;
}
