import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { LanguageService } from "@educom/brain/api";
import { callOf, invalid } from "./auth";
import { overrides, saveUserLanguage, userLanguage } from "../i18n";
import { KEYS, LOCALES, isLocale, translator } from "../i18n-dict";

/* Languages over the API (C-EDU-087). */
export function languageRoutes(r: ConnectRouter) {
  r.service(LanguageService, {
    async listLanguages(req, hc) {
      const { ctx } = callOf(hc);
      if (req.wordsFor && !isLocale(req.wordsFor)) throw invalid("words_for must be en, sw, fr, lg or ar");
      const t = req.wordsFor ? translator(req.wordsFor as never, await overrides()) : null;
      return {
        languages: LOCALES.map((l) => ({ code: l.code, name: l.name, direction: l.dir })),
        myLanguage: (await userLanguage(ctx.user.id)) ?? "",
        words: t ? KEYS.map((k) => ({ english: k, text: t(k) })) : [],
      };
    },
    async setMyLanguage(req, hc) {
      const { ctx } = callOf(hc);
      if (!isLocale(req.code)) throw invalid("code must be en, sw, fr, lg or ar");
      return { myLanguage: await saveUserLanguage(ctx, req.code) };
    },
  });
}
