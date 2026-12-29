import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { VideoService } from "@educom/brain/api";
import { callOf, uuid } from "./auth";
import { addVideo, assignableClasses, deleteVideo, getVideo, listVideos, recordWatch, updateVideo, videoReport } from "../video-lessons";
import { browseLibrary } from "../video-library";
import { embedUrl, watchUrl } from "../video-rules";

/* Video lessons over the API (C-EDU-090). Same rules as the screens: lib/video-lessons.ts. */
type V = Awaited<ReturnType<typeof listVideos>>[number];
const out = (v: V) => ({
  id: v.id, title: v.title, description: v.description, provider: v.source.provider, watchUrl: v.takenDown ? "" : watchUrl(v.source), embedUrl: v.takenDown ? "" : embedUrl(v.source),
  subjectId: v.subjectId ?? undefined, subject: v.subject ?? undefined, classes: v.classes.map((c) => ({ classId: c.id, name: c.name })), wholeSchool: v.wholeSchool, hidden: v.archived,
  addedBy: v.owner, editable: v.editable, createdAt: timestampFromDate(v.createdAt), myProgress: v.progress, myState: v.state, libraryVideoId: v.libraryVideoId ?? undefined, takenDown: v.takenDown,
});
const ids = (xs: string[]) => xs.map((x) => uuid(x, "class_ids", true)!);

export function videoRoutes(r: ConnectRouter) {
  r.service(VideoService, {
    async listVideos(req, hc) { const { ctx } = callOf(hc); return { videos: (await listVideos(ctx, { mine: req.mine })).map(out) }; },
    async getVideo(req, hc) { const { ctx } = callOf(hc); return { video: out(await getVideo(ctx, uuid(req.id, "id", true)!)) }; },
    async listVideoClasses(_req, hc) { const { ctx } = callOf(hc); return { classes: (await assignableClasses(ctx)).map((c) => ({ classId: c.id, name: c.name })) }; },
    async listLibraryVideos(req, hc) {
      const r = await browseLibrary(callOf(hc).ctx, { q: req.search, subject: req.subject, level: req.level, limit: req.limit > 0 ? req.limit : 30, offset: req.offset });
      return { ...r, videos: r.videos.map(({ source, credit, ...v }) => ({ ...v, provider: source.provider, watchUrl: watchUrl(source), embedUrl: embedUrl(source), madeBy: credit })) };
    },
    async addVideo(req, hc) {
      const { ctx } = callOf(hc);
      return { id: await addVideo(ctx, { title: req.title, description: req.description, url: req.url, libraryVideoId: uuid(req.libraryVideoId, "library_video_id"), subjectId: req.subjectId ? uuid(req.subjectId, "subject_id", true) : null, classIds: ids(req.classIds), wholeSchool: req.wholeSchool }) };
    },
    async updateVideo(req, hc) {
      const { ctx } = callOf(hc);
      await updateVideo(ctx, uuid(req.id, "id", true)!, { title: req.title, description: req.description, url: req.url, subjectId: req.subjectId ? uuid(req.subjectId, "subject_id", true) : null, classIds: ids(req.classIds), wholeSchool: req.wholeSchool, archived: req.hidden });
      return {};
    },
    async deleteVideo(req, hc) { const { ctx } = callOf(hc); await deleteVideo(ctx, uuid(req.id, "id", true)!); return {}; },
    async recordVideoWatch(req, hc) { const { ctx } = callOf(hc); return recordWatch(ctx, uuid(req.id, "id", true)!, { progress: req.progress, done: req.done }); },
    async getVideoReport(req, hc) {
      const { ctx } = callOf(hc);
      const r = await videoReport(ctx, uuid(req.id, "id", true)!);
      return { students: r.rows.map((x) => ({ userId: x.userId, name: x.name, className: x.className, progress: x.progress, state: x.state, lastAt: x.lastAt ? timestampFromDate(x.lastAt) : undefined })), watched: r.watched, started: r.started, total: r.total };
    },
  });
}
