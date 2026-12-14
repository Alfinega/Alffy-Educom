import { useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useStore } from "../store";
import { APP_VERSION, API_URL } from "../config";
import type { UpdateState } from "../updates";
import { Button, Card, H1, H2, Muted, Pill, Row, type Colors } from "../ui";
import type { Nav, Tab } from "../nav";
import { requestSave, useWebSaved } from "../web-saved";

const NATIVE_TAB: Record<string, Tab> = { home: "home", attendance: "attendance", timetable: "timetable", announcements: "news" };

export function More({ c, nav, update }: { c: Colors; nav: Nav; update: UpdateState }) {
  const store = useStore();
  const { snap, online, outbox } = store;
  const [switching, setSwitching] = useState(false);
  const saved = useWebSaved();
  if (!snap) return null;

  function signOut() {
    const go = () => { store.signOut(); };
    const msg = outbox.length ? `${outbox.length} change(s) haven't synced yet and will be lost if you sign out now.` : "You'll need your password to sign in again.";
    if (Platform.OS === "web") { if (globalThis.confirm?.(`Sign out? ${msg}`)) go(); return; }
    Alert.alert("Sign out?", msg, [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: go }]);
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <H1 c={c}>Everything</H1>
      <Muted c={c}>Everything here works offline. Changes you make offline are kept on this device and sent as soon as you're back online.</Muted>
      <SaveStatus c={c} online={online} saved={saved} />
      {snap.modules.map((g) => (
        <Card key={g.label} c={c} style={{ gap: 2 }}>
          <H2 c={c}>{g.label}</H2>
          {g.items.map((i) => {
            const native = i.native ? NATIVE_TAB[i.native] : null;
            return (
              <Pressable key={i.href} accessibilityRole="button"
                onPress={() => native ? nav.tab(native) : nav.web(i.href, i.label)}
                style={({ pressed }) => ({ paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", opacity: pressed ? 0.6 : 1, borderTopWidth: 1, borderColor: c.line })}>
                <Text style={{ color: c.fg, fontSize: 16 }}>{i.label}</Text>
                {native || saved.savedAt ? <Pill c={c} tone="ok" text="Works offline" /> : saved.progress ? <Pill c={c} text="Saving…" /> : null}
              </Pressable>
            );
          })}
        </Card>
      ))}

      {snap.switchedOff.length ? <Card c={c}><Muted c={c}>Switched off at your school right now: {snap.switchedOff.join(", ")}.</Muted></Card> : null}

      <Card c={c}>
        <H2 c={c}>Account</H2>
        <Text style={{ color: c.fg }}>{snap.user.name}</Text>
        <Muted c={c}>{snap.user.email}</Muted>
        {snap.schools.length > 1 ? (
          <View style={{ gap: 6, marginTop: 6 }}>
            <Muted c={c}>School</Muted>
            {snap.schools.map((sc) => (
              <Button key={sc.id} c={c} small kind={sc.id === snap.school.id ? "primary" : "secondary"} label={sc.name} disabled={!online || switching || sc.id === snap.school.id}
                onPress={async () => { setSwitching(true); try { await store.switchSchool(sc.id); } finally { setSwitching(false); } }} />
            ))}
            {!online ? <Muted c={c}>Switching schools needs internet.</Muted> : null}
          </View>
        ) : null}
        {snap.twoStep ? (
          <Row style={{ marginTop: 8, justifyContent: "space-between" }}>
            <Text style={{ color: c.fg }}>Two-step sign-in</Text>
            {snap.twoStep.on ? <Pill c={c} tone="ok" text="On" /> : <Button c={c} small label={online ? "Set up" : "Needs internet"} disabled={!online} onPress={nav.twoStep} />}
          </Row>
        ) : null}
        <Row style={{ marginTop: 8 }}>
          <View style={{ flex: 1 }}><Button c={c} small kind="secondary" label={online ? "Account and security" : "Needs internet"} disabled={!online} onPress={() => nav.web("/account", "Account")} /></View>
        </Row>
        <Button c={c} kind="danger" label="Sign out" onPress={signOut} />
      </Card>

      <Card c={c}>
        <H2 c={c}>About this app</H2>
        <Muted c={c}>EDUCOM {APP_VERSION} · {update.current}</Muted>
        <Muted c={c}>{update.status === "ready" ? "An update is ready." : update.status === "checking" || update.status === "downloading" ? "Checking for updates…" : update.status === "error" ? "Couldn't check for updates." : "Up to date."}</Muted>
        <Row>
          {update.status === "ready" ? <Button c={c} small label="Restart to update" onPress={update.apply} /> : <Button c={c} small kind="secondary" label="Check for updates" disabled={!online} onPress={update.check} />}
        </Row>
        <Muted c={c} style={{ fontSize: 12 }}>{API_URL}</Muted>
      </Card>
    </ScrollView>
  );
}

const when = (t: number) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** How far the offline copy of every screen has got, with a button to save everything now. */
function SaveStatus({ c, online, saved }: { c: Colors; online: boolean; saved: ReturnType<typeof useWebSaved> }) {
  const p = saved.progress;
  const text = p ? (p.total ? `Saving everything for offline use: ${p.saved} of ${p.total}…` : "Saving everything for offline use…")
    : saved.savedAt ? `Everything was saved on this device ${when(saved.savedAt)}. It updates by itself while you're online.`
    : saved.failedAt ? "Saving for offline use didn't finish. It will try again, or tap Save now."
    : online ? "Getting everything ready for offline use…" : "Everything will be saved for offline use next time you're online. Screens you've opened before already work.";
  return (
    <Card c={c} style={{ gap: 8 }}>
      <Muted c={c}>{text}</Muted>
      {!p ? <Button c={c} small kind="secondary" label={online ? "Save now" : "Save when back online"} disabled={!online} onPress={requestSave} /> : null}
    </Card>
  );
}
