import { useState, type ComponentType } from "react";
import { ActivityIndicator, Linking, Text, View } from "react-native";
import { WebView as RNWebView, type WebViewProps } from "react-native-webview";

// react-native-webview's class types don't line up with React 19's; the component itself is fine.
const WebView = RNWebView as unknown as ComponentType<WebViewProps>;
import { API_URL } from "../config";
import { Row, type Colors } from "../ui";

/** An EDUCOM screen shown inside the app. Offline it shows the copy saved on this device; changes are kept and sent later. */
export function Web({ c, url, title, onClose }: { c: Colors; url: string; title: string; onClose(): void }) {
  const [loading, setLoading] = useState(true);
  // If Android stops the page's process (low memory, often with the camera on), load the page again
  // instead of leaving a blank screen.
  const [round, setRound] = useState(0);
  const host = new URL(API_URL).host;
  return (
    <View style={{ flex: 1 }}>
      <Row style={{ padding: 12, borderBottomWidth: 1, borderColor: c.line, justifyContent: "space-between" }}>
        <Text style={{ color: c.accent, fontWeight: "700", fontSize: 16 }} onPress={onClose} accessibilityRole="button">‹ Back</Text>
        <Text style={{ color: c.fg, fontWeight: "700", flex: 1, textAlign: "center" }} numberOfLines={1}>{title}</Text>
        {loading ? <ActivityIndicator color={c.accent} /> : <View style={{ width: 20 }} />}
      </Row>
      <WebView
          key={round}
          source={{ uri: url }}
          onRenderProcessGone={() => { setLoading(true); setRound((r) => r + 1); }}
          onContentProcessDidTerminate={() => { setLoading(true); setRound((r) => r + 1); }}
          onLoadEnd={() => setLoading(false)}
          sharedCookiesEnabled
          setSupportMultipleWindows={false}
          // Online classes: the page asks for the camera or microphone; the phone then asks the person once.
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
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
    </View>
  );
}
