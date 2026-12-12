export const CASE_CATEGORIES = {
  abuse: "Abuse or neglect", bullying: "Bullying", online: "Online safety", self_harm: "Self-harm or mental health",
  grooming: "Grooming or exploitation", threat: "Threat of violence", other: "Something else",
} as const;
export type CaseCategory = keyof typeof CASE_CATEGORIES;
