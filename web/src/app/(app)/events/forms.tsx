"use client";
import { QuickForm } from "@/components/quick-form";
import { addEvent } from "./actions";
import { useT } from "@/lib/i18n-client";

export function EventForm({ streams, campuses, campusRequired, today }: {
  streams: { value: string; label: string }[]; campuses: { value: string; label: string }[]; campusRequired: boolean; today: string;
}) {
  const t = useT();
  return (
    <QuickForm action={addEvent} title={t("Add an event")} submit={t("Add event")} cols={3} fields={[
      { name: "title", label: t("Title"), required: true, placeholder: t("Visiting day") },
      { name: "day", label: t("Day"), type: "date", required: true, defaultValue: today },
      { name: "location", label: t("Place"), placeholder: t("Main hall") },
      { name: "startTime", label: t("Starts (blank = all day)"), type: "time" },
      { name: "endTime", label: t("Ends"), type: "time" },
      { name: "audience", label: t("For"), type: "select", required: true, defaultValue: "all", options: [
        { value: "all", label: t("Whole school") }, { value: "staff", label: t("Staff") }, { value: "parents", label: t("Parents") },
        { value: "students", label: t("Students") }, { value: "stream", label: t("One class (students and parents)") }] },
      { name: "streamId", label: t("Class (for one class)"), type: "select", options: streams },
      ...(campuses.length ? [{ name: "campusId", label: campusRequired ? t("Campus") : t("Campus (blank = every campus)"), type: "select" as const, required: campusRequired, options: campuses }] : []),
      { name: "repeat", label: t("Repeats"), type: "select", required: true, defaultValue: "none", options: [
        { value: "none", label: t("Does not repeat") }, { value: "weekly", label: t("Every week") }, { value: "monthly", label: t("Every month") }] },
      { name: "repeatUntil", label: t("Last day (for repeats)"), type: "date" },
      { name: "askRsvp", label: t("Ask people if they will come"), type: "checkbox" },
      { name: "details", label: t("Details"), type: "textarea", wide: true },
    ]} />
  );
}
