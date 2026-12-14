import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useStore } from "./store";
import type { Colors } from "./ui";
import type { Tab } from "./nav";

/** Where the person is now, so the sidebar can mark it. */
export type Here = { kind: "tab"; tab: Tab } | { kind: "web"; href: string } | { kind: "inbox" } | { kind: "twoStep" };

const NATIVE_TAB: Record<string, Tab> = { home: "home", attendance: "attendance", timetable: "timetable", announcements: "news" };

/** Wide screens (desktop, tablets) keep the sidebar open beside the content; phones use a drawer. */
export const useWide = () => useWindowDimensions().width >= 820;

type Props = {
  c: Colors;
  here: Here;
  tabs: { id: Tab; label: string; icon: string }[];
  unread: number;
  go: { tab(t: Tab): void; web(href: string, label: string): void; notifications(): void };
};

/**
 * Every part of EDUCOM, grouped like the website's sidebar. Only one group is open at a time: opening a group
 * folds the one that was open. The group holding the current screen starts open, and opens again after each move.
 */
export function SidebarList({ c, here, tabs, unread, go }: Props) {
  const { snap } = useStore();
  const hereKey = JSON.stringify(here);
  // The person's choice only counts on the screen where they made it; a new screen falls back to its own group.
  const [chosen, setChosen] = useState<{ at: string; label: string | null } | null>(null);
  if (!snap) return null;
  const mainTabs = new Set<Tab>(tabs.map((t) => t.id));
  const on = (k: Here) => JSON.stringify(k) === hereKey;
  const visible = (g: (typeof snap.modules)[number]) => g.items.filter((i) => !(i.native && mainTabs.has(NATIVE_TAB[i.native])));
  const isOn = (i: (typeof snap.modules)[number]["items"][number]) => {
    const native = i.native ? NATIVE_TAB[i.native] : null;
    return native ? on({ kind: "tab", tab: native }) : on({ kind: "web", href: i.href });
  };
  const current = snap.modules.find((g) => visible(g).some(isOn))?.label ?? null;
  const openLabel = chosen && chosen.at === hereKey ? chosen.label : current;

  return (
    <ScrollView contentContainerStyle={{ paddingVertical: 10, paddingHorizontal: 10 }} accessibilityRole="menu">
      {tabs.filter((t) => t.id !== "more").map((t) => (
        <Item key={t.id} c={c} icon={t.icon} label={t.label} active={on({ kind: "tab", tab: t.id })} onPress={() => go.tab(t.id)} />
      ))}
      <Item c={c} icon="🔔" label="Notifications" badge={unread} active={on({ kind: "inbox" })} onPress={go.notifications} />

      {snap.modules.map((g) => {
        const items = visible(g);
        if (!items.length) return null;
        const shut = openLabel !== g.label;
        return (
          <View key={g.label} style={{ marginTop: 14 }}>
            <Pressable onPress={() => setChosen({ at: hereKey, label: shut ? g.label : null })} accessibilityRole="button" accessibilityState={{ expanded: !shut }}
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase" }}>{g.label}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{shut ? "▸" : "▾"}</Text>
            </Pressable>
            {shut ? null : items.map((i) => {
              const native = i.native ? NATIVE_TAB[i.native] : null;
              return (
                <Item key={i.href} c={c} label={i.label}
                  active={isOn(i)}
                  onPress={() => (native ? go.tab(native) : go.web(i.href, i.label))} />
              );
            })}
          </View>
        );
      })}

      <View style={{ marginTop: 14, borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
        <Item c={c} icon="⚙" label="Account and app" active={on({ kind: "tab", tab: "more" })} onPress={() => go.tab("more")} />
      </View>
    </ScrollView>
  );
}

function Item({ c, label, icon, active, badge, onPress }: { c: Colors; label: string; icon?: string; active: boolean; badge?: number; onPress(): void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="menuitem" accessibilityState={{ selected: active }} accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 10, borderRadius: 10,
        backgroundColor: active ? c.okBg : hovered || pressed ? c.line : "transparent",
      })}>
      {icon ? <Text style={{ width: 20, textAlign: "center", color: active ? c.okFg : c.muted, fontSize: 16 }}>{icon}</Text> : <View style={{ width: 20 }} />}
      <Text style={{ flex: 1, color: active ? c.okFg : c.fg, fontWeight: active ? "700" : "500", fontSize: 15 }} numberOfLines={1}>{label}</Text>
      {badge ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "#dc2626", alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }}><Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{badge > 99 ? "99+" : badge}</Text></View> : null}
    </Pressable>
  );
}

/** Phone drawer: slides in from the left over the content; tap outside or Back to close. */
export function Drawer({ c, open, onClose, children }: { c: Colors; open: boolean; onClose(): void; children: React.ReactNode }) {
  // The drawer stays mounted, so its slide always runs on a view that already exists. Starting a native-driver
  // animation on a view that mounts in the same moment left it off screen on Android (the menu button did nothing).
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: open ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [open, t]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => sub.remove();
  }, [open, onClose]);
  const x = useRef(t.interpolate({ inputRange: [0, 1], outputRange: [-320, 0] })).current;
  return (
    <View pointerEvents={open ? "auto" : "none"} accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 20, elevation: 20 }}>
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.4)", opacity: t }}>
        <Pressable accessibilityLabel="Close menu" onPress={onClose} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 300, maxWidth: "85%", backgroundColor: c.card, borderRightWidth: 1, borderColor: c.line, elevation: 24, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}
