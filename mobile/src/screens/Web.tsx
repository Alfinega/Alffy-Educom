import { useState, type ComponentType } from "react";
import { ActivityIndicator, Linking, Text, View } from "react-native";
import { WebView as RNWebView, type WebViewProps } from "react-native-webview";

// react-native-webview's class types don't line up with React 19's; the component itself is fine.
const WebView = RNWebView as unknown as ComponentType<WebViewProps>;
import { API_URL } from "../config";
import { useStore } from "../store";
import { Button, Muted, Row, type Colors } from "../ui";

/** A website page inside the app, for modules that aren't built into the app. Needs a connection. */
export function Web({ c, url, title, onClose }: { c: Colors; url: string; title: string; onClose(): void }) {
  const { online } = useStore();
  const [loading, setLoading] = useState(true);
  const host = new URL(API_URL).host;
  return (
    <View style={{ flex: 1 }}>
      <Row style={{ padding: 12, borderBottomWidth: 1, borderColor: c.line, justifyContent: "space-between" }}>
        <Text style={{ color: c.accent, fontWeight: "700", fontSize: 16 }} onPress={onClose} accessibilityRole="button">‹ Back</Text>
        <Text style={{ color: c.fg, fontWeight: "700", flex: 1, textAlign: "center" }} numberOfLines={1}>{title}</Text>
        {loading ? <ActivityIndicator color={c.accent} /> : <View style={{ width: 20 }} />}
      </Row>
      {online ? (
        <WebView
          source={{ uri: url }}
          onLoadEnd={() => setLoading(false)}
          sharedCookiesEnabled
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(r) => {
            // Stay on EDUCOM; other sites open in the phone's browser.
            try {
              if (new URL(r.url).host === host || r.url.startsWith("about:")) return true;
            } catch { return false; }
            Linking.openURL(r.url).catch(() => {});
            return false;
          }}
          style={{ flex: 1, backgroundColor: c.bg }}
        />
      ) : (
        <View style={{ padding: 24, gap: 12 }}>
          <Muted c={c}>This page needs an internet connection. It will open again once you're back online.</Muted>
          <Button c={c} kind="secondary" label="Back" onPress={onClose} />
        </View>
      )}
    </View>
  );
}
