import { DESC_MAX, parseVideoUrl, TITLE_MAX, type VideoSource } from "./video-rules";

/* EDUCOM's own video library (C-EDU-124). Pure rules. */

export type LibraryInput = { title: string; description: string; url: string; subject: string; levels: string; topic: string; credit: string; rights: string; published: boolean };

/** "s1, S 2 ; S1" as ["S1", "S2"]. */
export const readLevels = (raw: string) => [...new Set(raw.split(/[,;\n]+/).map((x) => x.replace(/\s+/g, "").toUpperCase()).filter(Boolean))];

export function readLibraryVideo(v: LibraryInput): { ok: true; value: { title: string; description: string; subject: string; levels: string[]; topic: string; credit: string; rights: string; published: boolean; source: VideoSource } } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  const [title, description, subject, topic, credit, rights] = [v.title, v.description, v.subject, v.topic, v.credit, v.rights].map((x) => x.trim());
  if (!title) return no("Give the video a title.");
  if (title.length > TITLE_MAX) return no(`Keep the title under ${TITLE_MAX} characters.`);
  if (description.length > DESC_MAX) return no(`Keep the description under ${DESC_MAX.toLocaleString("en-GB")} characters.`);
  if (!subject || subject.length > 80) return no("Give the subject, in up to 80 characters.");
  if (topic.length > 120) return no("Keep the topic under 120 characters.");
  const levels = readLevels(v.levels);
  if (!levels.length || levels.length > 20 || levels.some((x) => x.length > 12)) return no("Give the classes it suits, for example S1, S2.");
  if (!credit || credit.length > 200) return no("Say who made it, in up to 200 characters.");
  if (rights.length < 10 || rights.length > 1000) return no("Say why EDUCOM may use it, in 10 to 1,000 characters. For example: made by EDUCOM, or the owner agreed in writing on 5 January.");
  const p = parseVideoUrl(v.url);
  if (!p.ok) return no(p.error);
  return { ok: true, value: { title, description, subject, levels, topic, credit, rights, published: v.published, source: p.source } };
}
