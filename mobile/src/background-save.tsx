import { useEffect, useRef, useState, type ComponentType } from "react";
import { View } from "react-native";
import { WebView as RNWebView, type WebViewProps } from "react-native-webview";
import { API_URL } from "./config";
import { useStore } from "./store";
import { getWebSaved, SAVE_EVERY, setSaveFailed, setSaveProgress, setWebSavedAt, useWebSaved } from "./web-saved";

const WebView = RNWebView as unknown as ComponentType<WebViewProps>;

/**
 * Keeps every EDUCOM screen this person can open, with its data, saved on the phone so it opens offline.
 * While online, an invisible view opens the Offline page, which saves everything and reports progress.
 * On sign-out it opens a page that forgets what was saved.
 */
export function BackgroundSave() {
  const { online, signedIn, snap, webLink } = useStore();
  const { requested } = useWebSaved();
  const [job, setJob] = useState<{ url: string; done: string } | null>(null);
  const wasSignedIn = useRef(signedIn);
  const starting = useRef(false);
  const lastTry = useRef(0);
  const lastRequest = useRef(0);

  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      setWebSavedAt(null);
      setJob({ url: `${API_URL}/offline-forget.html`, done: "educom:forgot" });
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  const ready = online && signedIn && !!snap;
  useEffect(() => {
    if (!ready || job || starting.current) return;
    const { savedAt } = getWebSaved();
    const asked = requested > lastRequest.current;
    const due = !savedAt || Date.now() - savedAt > SAVE_EVERY;
    if (!asked && (!due || Date.now() - lastTry.current < 5 * 60 * 1000)) return; // a failed try waits a little
    lastRequest.current = requested;
    lastTry.current = Date.now();
    starting.current = true;
    setSaveProgress({ saved: 0, total: 0 });
    webLink("/offline?warm=1")
      .then((url) => setJob({ url, done: "educom:warm-done" }))
      .catch(() => setSaveFailed())
      .finally(() => { starting.current = false; });
  }, [ready, job, requested, webLink]);

  // Never leave it running: give up after 10 minutes and try again later.
  useEffect(() => {
    if (!job) return;
    const t = setTimeout(() => { if (job.done === "educom:warm-done") setSaveFailed(); setJob(null); }, 10 * 60 * 1000);
    return () => clearTimeout(t);
  }, [job]);

  if (!job) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, bottom: 0, width: 24, height: 24, opacity: 0.01, overflow: "hidden" }}>
      <WebView
        source={{ uri: job.url }}
        sharedCookiesEnabled
        onMessage={(e) => {
          const m = e.nativeEvent.data;
          const p = /^educom:warm-progress:(\d+):(\d+)$/.exec(m);
          if (p) { setSaveProgress({ saved: Number(p[1]), total: Number(p[2]) }); return; }
          if (m !== job.done) return;
          if (job.done === "educom:warm-done") setWebSavedAt(Date.now());
          setJob(null);
        }}
        onError={() => { if (job.done === "educom:warm-done") setSaveFailed(); setJob(null); }}
      />
    </View>
  );
}
