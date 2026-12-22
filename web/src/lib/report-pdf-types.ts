import type { lscReportCard } from "./lsc-report-data";

type Learner = { id: string; firstName: string; lastName: string; studentNo: string; house: string | null; lin: string | null };

export type ReportCardData = {
  learner: Learner;
  marks: { scores: { subjectName: string; total: number | null; category: string }[]; average: number | null; gpa: number | null; position: number | null; ranked: number } | null;
  lsc: Awaited<ReturnType<typeof lscReportCard>> | null;
};

