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
import { Notifications, PromptModal } from "./screens/Notifications";
import { BrandLogo } from "./brand";
import { Drawer, SidebarList, useWide, type Here } from "./sidebar";
import { pageViewAvailable } from "./page-view";
import { PageHost } from "./screens/PageHost";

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
  const { addDeviceNotice } = store;
  useEffect(() => { if (update.status === "ready") addDeviceNotice("A new version of EDUCOM is ready. Restart the app to use it."); }, [update.status, addDeviceNotice]);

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
      style={{ position: "absolute", left: 16, right: 16, bottom: 24, backgroundColor: bg, borderRadius: 14, padding: 14, maxWidth: 560, alignSelf: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, elevation: 6 }}>
      <Text style={{ color: fg, fontWeight: "600" }}>{notice.text}</Text>
    </Pressable>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "attendance", label: "Attendance", icon: "✓" },
  { id: "timetable", label: "Timetable", icon: "▦" },
  { id: "news", label: "News", icon: "✉" },
  { id: "more", label: "Account and app", icon: "⚙" },
];

/** The bell: unread count; opens Notifications. */
function useUnread(seenAt: number) {
  const { feed, deviceNotices } = useStore();
  return (feed?.unread ?? 0) + deviceNotices.filter((x) => new Date(x.at).getTime() > seenAt).length;
}

function Bell({ c, onPress, seenAt }: { c: Colors; onPress(): void; seenAt: number }) {
  const n = useUnread(seenAt);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={n ? `Notifications, ${n} unread` : "Notifications"} hitSlop={8}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.fg, fontSize: 18 }}>🔔</Text>
      {n ? <View style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "#dc2626", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}><Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{n > 99 ? "99+" : n}</Text></View> : null}
    </Pressable>
  );
}

function Main({ c, update }: { c: Colors; update: ReturnType<typeof useAppUpdate> }) {
  const store = useStore();
  const snap = store.snap!;
  const wide = useWide();
  const [tab, setTab] = useState<Tab>("home");
  const [web, setWeb] = useState<{ url: string; title: string; href: string } | null>(null);
  const [twoStep, setTwoStep] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [seenAt, setSeenAt] = useState(() => Date.now());
  const [lastPage, setLastPage] = useState<string | null>(null);
  const [page, setPage] = useState<{ url: string; title: string; href: string } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const unread = useUnread(seenAt);
  const tabs = TABS.filter((t) => t.id !== "attendance" || snap.registers.length || snap.can.markAttendance)
    .filter((t) => t.id !== "timetable" || snap.timetable.length || snap.children.length);

  const here: Here = inbox ? { kind: "inbox" } : twoStep ? { kind: "twoStep" } : web ? { kind: "web", href: web.href } : page ? { kind: "web", href: page.href }
    : lastPage ? { kind: "web", href: lastPage } : { kind: "tab", tab };

  const nav: Nav = {
    tab: (t) => { setDrawer(false); setWeb(null); setPage(null); setTwoStep(false); setInbox(false); setLastPage(null); setTab(t); },
    twoStep: () => { setDrawer(false); setWeb(null); setPage(null); setInbox(false); setTwoStep(true); },
    notifications: () => { setDrawer(false); setWeb(null); setPage(null); setTwoStep(false); setInbox(true); setSeenAt(Date.now()); },
    async web(path, title) {
      setDrawer(false);
      setInbox(false);
      setTwoStep(false);
      // Online: sign the page in with a one-time link. Offline: open the copy saved on this device.
      let url = `${API_URL}${path}`;
      if (store.online) {
        try { url = await store.webLink(path); } catch { /* use the saved copy */ }
      }
      // Desktop: inside the main window, beside the menu. Android: the app's own page screen.
      if (pageViewAvailable()) { setLastPage(null); setPage({ url, title, href: path }); }
      else if (openWebWindow(url, title)) setLastPage(path);
      else setWeb({ url, title, href: path });
    },
  };

  const list = <SidebarList c={c} here={here} tabs={tabs} unread={unread} go={nav} />;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={() => (wide ? setSidebar((v) => !v) : setDrawer(true))} accessibilityRole="button"
            accessibilityLabel={wide ? (sidebar ? "Hide menu" : "Show menu") : "Open menu"} hitSlop={8}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: c.fg, fontSize: 20 }}>☰</Text>
          </Pressable>
          <BrandLogo size={28} /><Text style={{ color: c.accent, fontWeight: "800", letterSpacing: 1.5, fontSize: 18 }}>EDUCOM</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 10 }}>
          <Text style={{ color: c.muted, flexShrink: 1, marginLeft: 12 }} numberOfLines={1}>{snap.school.name}</Text>
          <Bell c={c} onPress={nav.notifications} seenAt={seenAt} />
        </View>
      </View>
      <View style={{ flex: 1, flexDirection: "row" }}>
        {wide && sidebar ? <View accessibilityRole="navigation" style={{ width: 264, borderRightWidth: 1, borderColor: c.line, backgroundColor: c.card }}>{list}</View> : null}
        <View style={{ flex: 1 }}>
          <View style={{ flex: 1, width: "100%", maxWidth: web || page ? undefined : 900, alignSelf: "center" }}>
            {page && !inbox && !twoStep ? <PageHost c={c} url={page.url} title={page.title} covered={drawer || !!store.feed?.prompt}
                onClose={() => setPage(null)}
                onFail={() => { openWebWindow(page.url, page.title); setLastPage(page.href); setPage(null); }} />
              : inbox ? <Notifications c={c} nav={nav} onClose={() => setInbox(false)} />
              : twoStep ? <TwoStep c={c} onClose={() => setTwoStep(false)} />
              : web ? <Web c={c} url={web.url} title={web.title} onClose={() => setWeb(null)} />
              : tab === "home" ? <Home c={c} nav={nav} />
              : tab === "attendance" ? <Attendance c={c} />
              : tab === "timetable" ? <Timetable c={c} />
              : tab === "news" ? <News c={c} />
              : <More c={c} nav={nav} update={update} />}
          </View>
        </View>
      </View>
      {!wide ? <Drawer c={c} open={drawer} onClose={() => setDrawer(false)}>{list}</Drawer> : null}
      <PromptModal c={c} />
    </View>
  );
}
