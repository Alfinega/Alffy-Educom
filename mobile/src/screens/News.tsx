import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useStore } from "../store";
import { Button, Card, Field, H1, H2, Muted, Pill, Row, timeAgo, type Colors } from "../ui";

const AUDIENCES = [{ id: "all", label: "Everyone" }, { id: "staff", label: "Staff" }, { id: "parents", label: "Parents" }, { id: "students", label: "Students" }] as const;

export function News({ c }: { c: Colors }) {
  const store = useStore();
  const { snap } = store;
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]["id"]>("all");
  const [busy, setBusy] = useState(false);
  if (!snap) return null;

  async function post() {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      await store.queue({ type: "announcement.post", title: title.trim(), body: body.trim(), audience });
      setTitle(""); setBody(""); setWriting(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: "space-between" }}>
        <H1 c={c}>Announcements</H1>
        {snap.can.sendAnnouncements && !writing ? <Button c={c} small label="New" onPress={() => setWriting(true)} /> : null}
      </Row>
      {writing ? (
        <Card c={c}>
          <H2 c={c}>New announcement</H2>
          <Field c={c} value={title} onChangeText={setTitle} placeholder="Title" maxLength={120} accessibilityLabel="Title" />
          <Field c={c} value={body} onChangeText={setBody} placeholder="Message" multiline maxLength={2000} style={{ minHeight: 110, textAlignVertical: "top" }} accessibilityLabel="Message" />
          <Row style={{ flexWrap: "wrap" }}>
            {AUDIENCES.map((a) => (
              <Pressable key={a.id} onPress={() => setAudience(a.id)} accessibilityRole="radio" accessibilityState={{ checked: audience === a.id }}
                style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: audience === a.id ? c.accent : c.line, minHeight: 40, justifyContent: "center" }}>
                <Text style={{ color: c.fg, fontWeight: audience === a.id ? "700" : "500" }}>{a.label}</Text>
              </Pressable>
            ))}
          </Row>
          <Muted c={c}>Shown in EDUCOM. To send it by SMS or email too, use the website.</Muted>
          <Row>
            <View style={{ flex: 1 }}><Button c={c} kind="secondary" label="Cancel" onPress={() => setWriting(false)} /></View>
            <View style={{ flex: 1 }}><Button c={c} label={store.online ? "Post" : "Post when online"} onPress={post} busy={busy} disabled={!title.trim() || !body.trim()} /></View>
          </Row>
        </Card>
      ) : null}
      {!snap.announcements.length ? <Card c={c}><Muted c={c}>No announcements yet.</Muted></Card> : null}
      {snap.announcements.map((a) => (
        <Card key={a.id} c={c}>
          <Row style={{ justifyContent: "space-between" }}>
            <Text style={{ color: c.fg, fontWeight: "700", fontSize: 16, flex: 1 }}>{a.title}</Text>
            {a.id.startsWith("pending-") ? <Pill c={c} tone="warn" text="Waiting to sync" /> : null}
          </Row>
          <Text style={{ color: c.fg, lineHeight: 21 }}>{a.body}</Text>
          <Muted c={c}>{timeAgo(a.createdAt)} · {AUDIENCES.find((x) => x.id === a.audience)?.label ?? "A class"}</Muted>
        </Card>
      ))}
    </ScrollView>
  );
}
