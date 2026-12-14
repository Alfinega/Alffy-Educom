import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

type Measurable = { measureInWindow(cb: (x: number, y: number, width: number, height: number) => void): void };
import { Row, type Colors } from "../ui";
import { hidePage, placePage, showPage, type Rect } from "../page-view";

/**
 * Desktop: the area beside the menu where an EDUCOM page is shown. The page itself is a native webview
 * placed over this area; `covered` hides it while something (the drawer, a sign-in prompt) must show on top.
 */
export function PageHost({ c, url, title, covered, onClose, onFail }: { c: Colors; url: string; title: string; covered: boolean; onClose(): void; onFail(): void }) {
  const box = useRef<Measurable | null>(null);
  const shownUrl = useRef<string | null>(null);
  const rect = useRef<Rect | null>(null);
  const [error, setError] = useState<string | null>(null);

  function measure(then: (r: Rect) => void) {
    box.current?.measureInWindow((x: number, y: number, width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      const r = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
      rect.current = r;
      then(r);
    });
  }

  function sync() {
    if (covered) return;
    measure(async (r) => {
      if (shownUrl.current === url) return placePage(r);
      shownUrl.current = url;
      setError(null);
      const res = await showPage(url, r);
      if (res === "ok") return;
      shownUrl.current = null;
      // Only an installer older than 0.3.4 opens a window; a newer one says what went wrong, here.
      if (res === "missing") onFail();
      else setError(res.error);
    });
  }

  useEffect(sync, [url, covered]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (covered) hidePage(); }, [covered]);
  useEffect(() => () => { hidePage(); }, []);

  return (
    <View style={{ flex: 1 }}>
      <Row style={{ padding: 12, borderBottomWidth: 1, borderColor: c.line, justifyContent: "space-between" }}>
        <Text style={{ color: c.accent, fontWeight: "700", fontSize: 16 }} onPress={onClose} accessibilityRole="button">‹ Back</Text>
        <Text style={{ color: c.fg, fontWeight: "700", flex: 1, textAlign: "center" }} numberOfLines={1}>{title}</Text>
        <View style={{ width: 50 }} />
      </Row>
      <View ref={box as never} onLayout={sync} style={{ flex: 1, backgroundColor: c.bg }}>
        {error ? (
          <View style={{ padding: 24, gap: 12 }}>
            <Text style={{ color: c.fg, fontWeight: "700", fontSize: 16 }}>This page couldn't open.</Text>
            <Text style={{ color: c.muted }} selectable>{error}</Text>
            <Text style={{ color: c.accent, fontWeight: "700" }} onPress={sync} accessibilityRole="button">Try again</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
