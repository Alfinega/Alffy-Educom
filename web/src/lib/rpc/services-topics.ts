import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { TopicProgressService } from "@educom/brain/api";
import { callOf, notFound, uuid } from "./auth";
import { listProgress, recordLesson, removeLesson, subjectProgress, type SubjectProgress } from "../topic-progress";

/* Topic progress over the API (C-EDU-117). Who sees and records what is decided in lib/topic-progress.ts, as on the pages. */

const out = ({ classId, className, subjectId, subject, topics, covered, started, percent }: SubjectProgress) => ({ classId, className, subjectId, subject, topics, covered, started, percent });

export function topicRoutes(r: ConnectRouter) {
  r.service(TopicProgressService, {
    async listTopicProgress(req, hc) {
      const v = await listProgress(callOf(hc).ctx, { streamId: uuid(req.classId, "class_id") });
      return { teaching: v.teaching.map(out), learners: v.learners.map((l) => ({ ...l, subjects: l.subjects.map(out) })) };
    },
    async getTopicProgress(req, hc) {
      const v = await subjectProgress(callOf(hc).ctx, uuid(req.classId, "class_id", true)!, uuid(req.subjectId, "subject_id", true)!);
      if (!v) throw notFound("No class and subject with those ids that this key's owner may see.");
      return {
        progress: out(v.progress), canRecord: v.canRecord,
        topics: v.topics.map((t) => ({ topicId: t.id, term: t.term, theme: t.theme ?? undefined, title: t.title, competency: t.competency, periods: t.periods ?? undefined, state: t.state, lessons: t.lessons.map((l) => ({ id: l.id, taughtOn: l.taughtOn, note: l.note, finished: l.finished, recordedBy: l.by ?? undefined })) })),
      };
    },
    async recordTopicLesson(req, hc) {
      const v = await recordLesson(callOf(hc).ctx, { streamId: uuid(req.classId, "class_id", true)!, topicId: uuid(req.topicId, "topic_id", true)!, taughtOn: req.taughtOn, note: req.note, finished: req.finished });
      return { id: v.id };
    },
    async removeTopicLesson(req, hc) { await removeLesson(callOf(hc).ctx, uuid(req.id, "id", true)!); return {}; },
  });
}
