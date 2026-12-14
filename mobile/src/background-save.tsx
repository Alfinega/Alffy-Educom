import { useEffect, useRef, useState, type ComponentType } from "react";
import { View } from "react-native";
import { WebView as RNWebView, type WebViewProps } from "react-native-webview";
import { API_URL } from "./config";
import { useStore } from "./store";
import { getWebSavedAt, SAVE_EVERY, setWebSavedAt } from "./web-saved";

const WebView = RNWebView as unknown as ComponentType<WebViewProps>;

/**
 * Keeps every website page this person can open saved on the phone, so they open offline too.
 * While online, a hidden web view opens the website's Offline page, which saves everything and says when it's done.
 * On sign-out it opens a page that forgets what was saved.
 */
export function BackgroundSave() {
  const { online, signedIn, snap, webLink } = useStore();
  const [job, setJob] = useState<{ url: string; done: string } | null>(null);
  const wasSignedIn = useRef(signedIn);
  const tried = useRef(0);

  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      setWebSavedAt(null);
      setJob({ url: `${API_URL}/offline-forget.html`, done: "educom:forgot" });
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  useEffect(() => {
    if (!online || !signedIn || !snap || job) return;
    const last = getWebSavedAt();
    if (last && Date.now() - last < SAVE_EVERY) return;
    if (Date.now() - tried.current < 10 * 60 * 1000) return; // a failed try waits a while
    tried.current = Date.now();
    let cancelled = false;
    webLink("/offline?warm=1").then((url) => { if (!cancelled) setJob({ url, done: "educom:warm-done" }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [online, signedIn, snap, job, webLink]);

  // Never leave it running: give up after 8 minutes and try again later.
  useEffect(() => {
    if (!job) return;
    const t = setTimeout(() => setJob(null), 8 * 60 * 1000);
    return () => clearTimeout(t);
  }, [job]);

  if (!job) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}>
      <WebView
        source={{ uri: job.url }}
        sharedCookiesEnabled
        onMessage={(e) => {
          if (e.nativeEvent.data !== job.done) return;
          if (job.done === "educom:warm-done") setWebSavedAt(Date.now());
          setJob(null);
        }}
      />
    </View>
  );
}
