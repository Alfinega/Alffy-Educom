"use client";
import { QuickForm } from "@/components/quick-form";
import { addEvent } from "./actions";

export function EventForm({ streams, campuses, campusRequired, today }: {
  streams: { value: string; label: string }[]; campuses: { value: string; label: string }[]; campusRequired: boolean; today: string;
}) {
  return (
    <QuickForm action={addEvent} title="Add an event" submit="Add event" cols={3} fields={[
      { name: "title", label: "Title", required: true, placeholder: "Visiting day" },
      { name: "day", label: "Day", type: "date", required: true, defaultValue: today },
      { name: "location", label: "Place", placeholder: "Main hall" },
      { name: "startTime", label: "Starts (blank = all day)", type: "time" },
      { name: "endTime", label: "Ends", type: "time" },
      { name: "audience", label: "For", type: "select", required: true, defaultValue: "all", options: [
        { value: "all", label: "Whole school" }, { value: "staff", label: "Staff" }, { value: "parents", label: "Parents" },
        { value: "students", label: "Students" }, { value: "stream", label: "One class (students and parents)" }] },
      { name: "streamId", label: "Class (for one class)", type: "select", options: streams },
      ...(campuses.length ? [{ name: "campusId", label: campusRequired ? "Campus" : "Campus (blank = every campus)", type: "select" as const, required: campusRequired, options: campuses }] : []),
      { name: "repeat", label: "Repeats", type: "select", required: true, defaultValue: "none", options: [
        { value: "none", label: "Does not repeat" }, { value: "weekly", label: "Every week" }, { value: "monthly", label: "Every month" }] },
      { name: "repeatUntil", label: "Last day (for repeats)", type: "date" },
      { name: "askRsvp", label: "Ask people if they will come", type: "checkbox" },
      { name: "details", label: "Details", type: "textarea", wide: true },
    ]} />
  );
}
