/* Promotion for classes on the Lower Secondary Curriculum (C-EDU-031). Pure, so it is unit-tested.
   The new curriculum has no marks or pass mark, so promotion is a school policy (R-EDU-032):
   - "all": every learner with scores moves up (the default; repetition is the school's call per learner).
   - "levels": move up when the average of the subjects' year levels reaches a minimum, no more than a set number of
     subjects sit at Basic (below 1.5), and, if the school asks, the learner has a scored project that year. */

import type { PromotionResult } from "@/db/schema";

export type LscPromotionRule = { rule: "all" | "levels"; minLevel: number; maxBasicSubjects: number; requireProject: boolean };

export const DEFAULT_LSC_RULE: LscPromotionRule = { rule: "all", minLevel: 1.5, maxBasicSubjects: 3, requireProject: false };

export function lscRule(v: Partial<LscPromotionRule> | undefined): LscPromotionRule {
  const r = { ...DEFAULT_LSC_RULE, ...(v ?? {}) };
  return {
    rule: r.rule === "levels" ? "levels" : "all",
    minLevel: Math.min(3, Math.max(0, Number(r.minLevel) || 0)),
    maxBasicSubjects: Math.min(12, Math.max(0, Math.trunc(Number(r.maxBasicSubjects) || 0))),
    requireProject: !!r.requireProject,
  };
}

const round1 = (n: number) => Math.round(n * 10 + Number.EPSILON * 10) / 10;

export function lscPromotionDecision(
  student: { studentId: string; name: string },
  subjects: { name: string; level: number | null }[],
  hasProject: boolean,
  rule: LscPromotionRule,
  isFinalLevel: boolean,
): PromotionResult {
  const scored = subjects.filter((x) => x.level != null) as { name: string; level: number }[];
  if (!scored.length) return { ...student, average: null, failed: 0, failedCore: [], decision: "no_results", distinction: false, model: "lsc" };
  const average = round1(scored.reduce((a, b) => a + b.level, 0) / scored.length);
  const basic = scored.filter((x) => x.level < 1.5).map((x) => x.name);
  const noProject = !hasProject;
  const passes = rule.rule === "all"
    || (average >= rule.minLevel && basic.length <= rule.maxBasicSubjects && !(rule.requireProject && noProject));
  return {
    ...student,
    average,
    failed: basic.length,
    failedCore: [],
    decision: passes ? (isFinalLevel ? "graduate" : "promote") : "repeat",
    // The new curriculum doesn't rank learners, so no distinctions (D-EDU-073).
    distinction: false,
    model: "lsc",
    basic,
    ...(noProject ? { noProject: true } : {}),
  };
}
