import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";
import type { AppRegister, AttendanceStatus } from "@educom/brain/app";
import { useStore } from "../store";
import { Button, Card, H1, H2, Muted, Pill, Row, type Colors } from "../ui";

const STATUSES: { id: AttendanceStatus; label: string }[] = [
  { id: "present", label: "Present" }, { id: "late", label: "Late" }, { id: "absent", label: "Absent" }, { id: "excused", label: "Excused" },
];

export function Attendance({ c }: { c: Colors }) {
  const { snap, outbox } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  if (!snap) return null;
  const reg = snap.registers.find((r) => r.streamId === open);
  if (reg) return <Register c={c} reg={reg} today={snap.today} canMark={snap.can.markAttendance && snap.weekday > 0} onBack={() => setOpen(null)} />;

  const waiting = new Set(outbox.filter((o) => o.type === "attendance.mark").map((o) => (o as { streamId: string }).streamId));
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <H1 c={c}>Attendance</H1>
      <Muted c={c}>{snap.weekday ? `Today, ${snap.today}. Registers work offline and sync when you're back online.` : "It's the weekend, so there are no registers to take."}</Muted>
      {!snap.registers.length ? <Card c={c}><Muted c={c}>You have no classes to take attendance for. Ask the school admin to assign your classes.</Muted></Card> : null}
      {snap.registers.map((r) => {
        const marked = Object.keys(r.today).length;
        return (
          <Pressable key={r.streamId} accessibilityRole="button" onPress={() => setOpen(r.streamId)}>
            <Card c={c}>
              <Row style={{ justifyContent: "space-between" }}>
                <H2 c={c}>{r.label}</H2>
                {waiting.has(r.streamId) ? <Pill c={c} tone="warn" text="Waiting to sync" /> : marked >= r.students.length && r.students.length ? <Pill c={c} tone="ok" text="Done" /> : null}
              </Row>
              <Muted c={c}>{marked} of {r.students.length} marked today</Muted>
            </Card>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Register({ c, reg, today, canMark, onBack }: { c: Colors; reg: AppRegister; today: string; canMark: boolean; onBack(): void }) {
  const store = useStore();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>(() => ({ ...(reg.today as Record<string, AttendanceStatus>) }));
  const [busy, setBusy] = useState(false);
  const changed = useMemo(() => reg.students.filter((st) => marks[st.id] && marks[st.id] !== reg.today[st.id]), [marks, reg]);
  const counts = STATUSES.map((x) => ({ ...x, n: Object.values(marks).filter((m) => m === x.id).length }));

  async function save() {
    if (!changed.length) return;
    setBusy(true);
    try {
      await store.queue({ type: "attendance.mark", streamId: reg.streamId, date: today, rows: changed.map((st) => ({ studentId: st.id, status: marks[st.id] })) });
      onBack();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, gap: 8, borderBottomWidth: 1, borderColor: c.line }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={{ color: c.accent, fontWeight: "700", fontSize: 16 }} onPress={onBack} accessibilityRole="button">‹ Classes</Text>
          <Muted c={c}>{today}</Muted>
        </Row>
        <H1 c={c}>{reg.label}</H1>
        <Muted c={c}>{counts.map((x) => `${x.label} ${x.n}`).join(" · ")} · Not marked {reg.students.length - Object.keys(marks).length}</Muted>
        {canMark ? (
          <Row>
            <Button c={c} small kind="secondary" label="Mark the rest present" onPress={() => setMarks((m) => ({ ...Object.fromEntries(reg.students.map((st) => [st.id, "present" as AttendanceStatus])), ...m }))} />
          </Row>
        ) : <Muted c={c}>You can view this register but not change it.</Muted>}
      </View>
      <FlatList
        data={reg.students}
        keyExtractor={(st) => st.id}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 120 }}
        renderItem={({ item: st }) => (
          <Card c={c} style={{ padding: 12 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: c.fg, fontWeight: "600", flex: 1 }}>{st.name}</Text>
              <Muted c={c}>{st.studentNo}</Muted>
            </Row>
            <Row style={{ flexWrap: "wrap" }}>
              {STATUSES.map((x) => {
                const on = marks[st.id] === x.id;
                return (
                  <Pressable key={x.id} disabled={!canMark} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !canMark }} accessibilityLabel={`${st.name}: ${x.label}`}
                    onPress={() => setMarks((m) => ({ ...m, [st.id]: x.id }))}
                    style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, minHeight: 40, justifyContent: "center",
                      borderColor: on ? (x.id === "absent" ? c.errFg : c.accent) : c.line, backgroundColor: on ? (x.id === "absent" ? c.errBg : c.okBg) : "transparent" }}>
                    <Text style={{ color: on ? (x.id === "absent" ? c.errFg : c.okFg) : c.fg, fontWeight: on ? "700" : "500" }}>{x.label}</Text>
                  </Pressable>
                );
              })}
            </Row>
          </Card>
        )}
      />
      {canMark ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, backgroundColor: c.bg, borderTopWidth: 1, borderColor: c.line }}>
          <Button c={c} label={changed.length ? `Save ${changed.length} mark${changed.length === 1 ? "" : "s"}${store.online ? "" : " on this device"}` : "No changes"} disabled={!changed.length} busy={busy} onPress={save} />
        </View>
      ) : null}
    </View>
  );
}
