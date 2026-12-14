import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { StoreProvider, useStore } from "./store";
import { useColors, clock, type Colors } from "./ui";
import { useAppUpdate, markBooted } from "./updates";
import { openWebWindow } from "./open-web";
import type { Nav, Tab } from "./nav";
import { SignIn } from "./screens/SignIn";
import { Home } from "./screens/Home";
import { Attendance } from "./screens/Attendance";
import { Timetable } from "./screens/Timetable";
import { News } from "./screens/News";
import { More } from "./screens/More";
import { Web } from "./screens/Web";
import { BackgroundSave } from "./background-save";
import { API_URL } from "./config";
import { TwoStep } from "./screens/TwoStep";
import { BrandLogo } from "./brand";

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const c = useColors();
  const store = useStore();
  const update = useAppUpdate(store.online);
  useEffect(() => { if (store.ready) markBooted(); }, [store.ready]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={["top", "left", "right", "bottom"]}>
      <StatusBar style="auto" />
      <Banner c={c} />
      {update.status === "ready" ? (
        <Pressable onPress={update.apply} accessibilityRole="button" style={{ backgroundColor: c.okBg, paddingVertical: 8, paddingHorizontal: 16 }}>
          <Text style={{ color: c.okFg, fontWeight: "600" }}>A new version of EDUCOM is ready. Tap to restart.</Text>
        </Pressable>
      ) : null}
      {!store.ready ? <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={c.accent} /></View>
        : store.signedIn && store.snap ? <Main c={c} update={update} />
        : <SignIn c={c} />}
      <Toast c={c} />
      <BackgroundSave />
    </SafeAreaView>
  );
}

/** Always tells the person whether they're offline and what that means. */
function Banner({ c }: { c: Colors }) {
  const { online, snap, outbox, syncing, signedIn } = useStore();
  if (online && !syncing) return outbox.length && signedIn ? <Line c={c} tone="warn" text={`${outbox.length} change${outbox.length === 1 ? "" : "s"} waiting to sync.`} /> : null;
  if (online && syncing) return <Line c={c} tone="plain" text={outbox.length ? `Syncing ${outbox.length} change${outbox.length === 1 ? "" : "s"}…` : "Updating…"} />;
  return (
    <Line c={c} tone="warn" text={`You're offline.${snap ? ` Showing what was saved at ${clock(snap.at)}.` : ""}${outbox.length ? ` ${outbox.length} change${outbox.length === 1 ? "" : "s"} will sync when you're back online.` : " Saved pages still open; changes are kept until you're back online."}`} />
  );
}

function Line({ c, text, tone }: { c: Colors; text: string; tone: "warn" | "plain" }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ backgroundColor: tone === "warn" ? c.warnBg : c.card, paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: c.line }}>
      <Text style={{ color: tone === "warn" ? c.warnFg : c.muted, fontWeight: "600" }}>{text}</Text>
    </View>
  );
}

function Toast({ c }: { c: Colors }) {
  const { notice, dismissNotice } = useStore();
  if (!notice) return null;
  const [bg, fg] = notice.tone === "ok" ? [c.okBg, c.okFg] : notice.tone === "warn" ? [c.warnBg, c.warnFg] : [c.errBg, c.errFg];
  return (
    <Pressable onPress={dismissNotice} accessibilityRole="alert" accessibilityLiveRegion="assertive" accessibilityHint="Tap to dismiss"
      style={{ position: "absolute", left: 16, right: 16, bottom: 84, backgroundColor: bg, borderRadius: 14, padding: 14, maxWidth: 560, alignSelf: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, elevation: 6 }}>
      <Text style={{ color: fg, fontWeight: "600" }}>{notice.text}</Text>
    </Pressable>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "attendance", label: "Attendance", icon: "✓" },
  { id: "timetable", label: "Timetable", icon: "▦" },
  { id: "news", label: "News", icon: "✉" },
  { id: "more", label: "More", icon: "≡" },
];

function Main({ c, update }: { c: Colors; update: ReturnType<typeof useAppUpdate> }) {
  const store = useStore();
  const snap = store.snap!;
  const [tab, setTab] = useState<Tab>("home");
  const [web, setWeb] = useState<{ url: string; title: string } | null>(null);
  const [twoStep, setTwoStep] = useState(false);
  const tabs = TABS.filter((t) => t.id !== "attendance" || snap.registers.length || snap.can.markAttendance)
    .filter((t) => t.id !== "timetable" || snap.timetable.length || snap.children.length);

  const nav: Nav = {
    tab: (t) => { setWeb(null); setTwoStep(false); setTab(t); },
    twoStep: () => { setWeb(null); setTwoStep(true); },
    async web(path, title) {
      // Online: sign the page in with a one-time link. Offline: open the copy saved on this device.
      let url = `${API_URL}${path}`;
      if (store.online) {
        try { url = await store.webLink(path); } catch { /* use the saved copy */ }
      }
      if (!openWebWindow(url, title)) setWeb({ url, title });
    },
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><BrandLogo size={28} /><Text style={{ color: c.accent, fontWeight: "800", letterSpacing: 1.5, fontSize: 18 }}>EDUCOM</Text></View>
        <Text style={{ color: c.muted, flexShrink: 1, marginLeft: 12 }} numberOfLines={1}>{snap.school.name}</Text>
      </View>
      <View style={{ flex: 1, width: "100%", maxWidth: 900, alignSelf: "center" }}>
        {twoStep ? <TwoStep c={c} onClose={() => setTwoStep(false)} />
          : web ? <Web c={c} url={web.url} title={web.title} onClose={() => setWeb(null)} />
          : tab === "home" ? <Home c={c} nav={nav} />
          : tab === "attendance" ? <Attendance c={c} />
          : tab === "timetable" ? <Timetable c={c} />
          : tab === "news" ? <News c={c} />
          : <More c={c} nav={nav} update={update} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", borderTopWidth: 1, borderColor: c.line, backgroundColor: c.card }}>
        {tabs.map((t) => {
          const on = tab === t.id && !web && !twoStep;
          return (
            <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label} onPress={() => nav.tab(t.id)}
              style={{ flex: 1, alignItems: "center", paddingVertical: 8, minHeight: 56, justifyContent: "center" }}>
              <Text style={{ color: on ? c.accent : c.muted, fontSize: 18 }}>{t.icon}</Text>
              <Text style={{ color: on ? c.accent : c.muted, fontSize: 12, fontWeight: on ? "700" : "500" }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
