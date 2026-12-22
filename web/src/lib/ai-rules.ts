/* AI workspace (C-EDU-091). Pure rules: modes, limits, who may use it, the instructions the model gets. Unit-tested without a database. */

export const AI_MODES = ["assistant", "writing", "tutor"] as const;
export type AiMode = (typeof AI_MODES)[number];
export const AI_MODE_LABEL: Record<AiMode, string> = { assistant: "Assistant", writing: "Writing help", tutor: "Tutor" };
export const WRITING_TASKS = { improve: "Improve it", simplify: "Make it simpler", proofread: "Check spelling and grammar", summarise: "Summarise it", formal: "Make it more formal" } as const;
export type WritingTask = keyof typeof WRITING_TASKS;

export const INPUT_MAX = 8000, HISTORY_MAX = 20, TITLE_MAX = 80, DEFAULT_DAILY_LIMIT = 30, MAX_DAILY_LIMIT = 500;
export const DEFAULT_MODEL = "claude-opus-5-6";

export type AiSchoolSettings = { staff: boolean; students: boolean; parents: boolean; dailyLimit: number };
export const AI_SCHOOL_DEFAULT: AiSchoolSettings = { staff: false, students: false, parents: false, dailyLimit: DEFAULT_DAILY_LIMIT };
export type AiPlatform = { enabled: boolean; model?: string };
export type AiAudience = "staff" | "student" | "parent";

/** Why this person can't use the AI workspace now, or null when they can. Checks run from the widest switch inwards. */
export function aiRefusal(v: { configured: boolean; platform: AiPlatform | null; school: AiSchoolSettings; audience: AiAudience | null; crossBorderRefused?: boolean; usedToday: number }): string | null {
  if (!v.configured || !v.platform?.enabled) return "The AI workspace isn't switched on for EDUCOM yet.";
  if (!v.audience) return "The AI workspace isn't part of your account.";
  const on = v.audience === "staff" ? v.school.staff : v.audience === "student" ? v.school.students : v.school.parents;
  if (!on) return `Your school hasn't turned on the AI workspace for ${v.audience === "staff" ? "staff" : v.audience === "student" ? "students" : "parents"}.`;
  if (v.audience === "student" && v.crossBorderRefused) return "Your records can't be sent to services outside Uganda, so the AI workspace isn't available to you. Your parent or the school can change this.";
  if (v.usedToday >= v.school.dailyLimit) return `You've used today's ${v.school.dailyLimit} questions. You can ask more tomorrow.`;
  return null;
}

export function cleanSchoolAi(v: Partial<AiSchoolSettings> | null | undefined): AiSchoolSettings {
  const n = Math.round(Number(v?.dailyLimit ?? DEFAULT_DAILY_LIMIT));
  return { staff: !!v?.staff, students: !!v?.students, parents: !!v?.parents, dailyLimit: Number.isFinite(n) ? Math.min(MAX_DAILY_LIMIT, Math.max(1, n)) : DEFAULT_DAILY_LIMIT };
}

export function inputRefusal(text: string): string | null {
  if (!text.trim()) return "Write something first.";
  if (text.length > INPUT_MAX) return `Keep it under ${INPUT_MAX.toLocaleString("en-GB")} characters.`;
  return null;
}

export const titleFrom = (text: string) => { const t = text.replace(/\s+/g, " ").trim(); return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1)}…` : t; };

/** The system instructions. Kept fixed per mode and audience so the provider can cache them. */
export function systemPrompt(mode: AiMode, audience: AiAudience, minor: boolean, school: string): string {
  const lines = [
    `You are the AI helper inside EDUCOM, the school management system used by ${school}. You are talking with a ${audience === "staff" ? "member of staff" : audience === "student" ? "student" : "parent or guardian"}.`,
    "Be accurate and plain-spoken. If you are not sure, say so. Keep answers short unless asked for more. Use British English spelling.",
    "You cannot see the school's records, marks, fees or messages, and you cannot take actions in EDUCOM. If asked, say so and suggest who at the school can help.",
    "Do not ask for or repeat personal details such as phone numbers, addresses, passwords or ID numbers.",
  ];
  if (minor) lines.push(
    "The person is under 18. Keep everything suitable for a school student. Do not discuss sexual content, self-harm methods, weapons, drugs or other unsafe topics; if they raise a worry about their safety or wellbeing, respond kindly and encourage them to talk to a trusted adult, their teacher or the school counsellor.",
  );
  if (mode === "assistant") lines.push(audience === "staff"
    ? "Help with teaching and school work: lesson plans, schemes of work, explanations, quiz questions, letters and notices."
    : "Help with school work and questions about learning.");
  if (mode === "writing") lines.push(
    "You help with a piece of writing the person pastes. Do the task they choose and return only the result, then a short list of the main changes.",
    audience === "student" ? "For a student, keep their own words and ideas wherever you can, and explain each change so they learn from it. Do not write new content for an assignment." : "Keep the writer's meaning and voice.",
  );
  if (mode === "tutor") lines.push(
    "You are a patient tutor. Work out what the student already knows, explain one step at a time with a short example, and ask a question to check understanding before moving on.",
    "Do not just give the final answer to homework or test questions; guide them to it. Follow the Ugandan curriculum (NCDC) where it applies.",
  );
  return lines.join("\n");
}

export function writingPrompt(task: WritingTask, text: string) {
  return `${WRITING_TASKS[task]}:\n\n${text}`;
}
