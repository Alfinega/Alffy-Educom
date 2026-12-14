import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { AppNotification } from "@educom/brain/app";
import { useStore } from "../store";
import { Button, Card, H1, Muted, Row, timeAgo, type Colors } from "../ui";
import type { Nav } from "../nav";

/** Everything sent to this person: sign-ins, security changes and system notices. */
export function Notifications({ c, nav, onClose }: { c: Colors; nav: Nav; onClose(): void }) {
  const { feed, markRead, online } = useStore();
  const items = feed?.items ?? [];
  function open(i: AppNotification) {
    if (!i.read) markRead([i.id]);
    if (i.href && online) nav.web(i.href, i.title);
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <H1 c={c}>Notifications</H1>
        <Button c={c} small kind="secondary" label="Close" onPress={onClose} />
      </Row>
      {feed?.unread ? <Row><Button c={c} small kind="secondary" label="Mark all read" disabled={!online} onPress={() => markRead("all")} /></Row> : null}
      {!items.length ? <Muted c={c}>{online ? "Nothing yet." : "You're offline. Notifications will show when you're back online."}</Muted> : null}
      {items.map((i) => (
        <Pressable key={i.id} onPress={() => open(i)} accessibilityRole="button" accessibilityLabel={`${i.read ? "" : "Unread. "}${i.title}`}>
          <Card c={c} style={i.read ? undefined : { borderColor: c.accent, borderWidth: 1.5 }}>
            <Row style={{ alignItems: "flex-start" }}>
              {!i.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent, marginTop: 6 }} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.fg, fontWeight: "700" }}>{i.title}</Text>
                {i.body ? <Muted c={c}>{i.body}</Muted> : null}
                <Muted c={c} style={{ fontSize: 12 }}>{timeAgo(i.createdAt)}{i.href ? " · Tap to open" : ""}</Muted>
              </View>
            </Row>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** "Are you trying to sign in?" over whatever is on screen, when a sign-in waits for this person's answer. */
export function PromptModal({ c }: { c: Colors }) {
  const { feed, decidePrompt } = useStore();
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const p = feed?.prompt ?? null;
  if (!p && !answer) return null;

  async function decide(a: number | "deny") {
    if (!p) return;
    setBusy(true);
    try { setAnswer(await decidePrompt(p.id, a)); }
    catch (e) { setAnswer({ ok: false, message: e instanceof Error ? e.message : "Couldn't send your answer." }); }
    finally { setBusy(false); }
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => setAnswer(null)}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: 20 }}>
        <View accessibilityRole="alert" style={{ backgroundColor: c.card, borderRadius: 20, padding: 20, gap: 14, maxWidth: 420, width: "100%", alignSelf: "center" }}>
          {answer ? (
            <>
              <Text style={{ color: c.fg, fontSize: 20, fontWeight: "800" }}>{answer.ok ? "Sign-in approved" : "Sign-in blocked"}</Text>
              <Text style={{ color: c.fg }}>{answer.message}</Text>
              <Button c={c} kind="secondary" label="Close" onPress={() => setAnswer(null)} />
            </>
          ) : p ? (
            <>
              <Text style={{ color: c.fg, fontSize: 20, fontWeight: "800" }}>Are you trying to sign in?</Text>
              <Muted c={c}>{p.device}{p.ip ? ` · ${p.ip}` : ""} · {timeAgo(p.createdAt)}</Muted>
              <Text style={{ color: c.fg }}>If it's you, tap the number shown on the screen you're signing in on.</Text>
              <Row style={{ justifyContent: "center", gap: 14 }}>
                {p.choices.map((n) => (
                  <Pressable key={n} disabled={busy} onPress={() => decide(n)} accessibilityRole="button" accessibilityLabel={`Number ${n}`}
                    style={({ pressed }) => ({ width: 68, height: 68, borderRadius: 34, borderWidth: 2, borderColor: c.accent, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : pressed ? 0.6 : 1 })}>
                    <Text style={{ color: c.accent, fontSize: 26, fontWeight: "800" }}>{n}</Text>
                  </Pressable>
                ))}
              </Row>
              <Button c={c} kind="danger" label="No, it's not me" busy={busy} onPress={() => decide("deny")} />
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
