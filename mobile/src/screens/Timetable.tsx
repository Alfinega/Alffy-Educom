import { useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import type { AppLesson } from "@educom/brain/app";
import { useStore } from "../store";
import { Card, H1, H2, Muted, Row, type Colors } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export function Timetable({ c }: { c: Colors }) {
  const { snap } = useStore();
  const [day, setDay] = useState(() => (snap?.weekday || 1));
  if (!snap) return null;
  const groups: { title: string | null; lessons: AppLesson[] }[] = snap.children.length
    ? snap.children.map((k) => ({ title: k.name, lessons: k.lessons }))
    : [{ title: null, lessons: snap.timetable }];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <H1 c={c}>Timetable</H1>
      <Row style={{ flexWrap: "wrap" }}>
        {DAYS.map((d, i) => {
          const on = day === i + 1;
          return (
            <Pressable key={d} onPress={() => setDay(i + 1)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, minHeight: 40, justifyContent: "center", backgroundColor: on ? c.accent : "transparent", borderWidth: 1.5, borderColor: on ? c.accent : c.line }}>
              <Text style={{ color: on ? "#fff" : c.fg, fontWeight: "700" }}>{d}{snap.weekday === i + 1 ? " (today)" : ""}</Text>
            </Pressable>
          );
        })}
      </Row>
      {groups.map((g) => {
        const lessons = g.lessons.filter((l) => l.day === day);
        return (
          <Card key={g.title ?? "mine"} c={c}>
            {g.title ? <H2 c={c}>{g.title}</H2> : null}
            {lessons.length ? lessons.map((l) => (
              <Row key={`${l.period}-${l.stream}`}>
                <Text style={{ color: c.muted, width: 52 }}>{l.time}</Text>
                <Text style={{ color: c.fg, flex: 1 }}>{l.subject}{g.title ? "" : ` · ${l.stream}`}{l.room ? ` · ${l.room}` : ""}</Text>
              </Row>
            )) : <Muted c={c}>{snap.timetable.length || snap.children.some((k) => k.lessons.length) ? "No lessons this day." : "No timetable has been set for this term yet."}</Muted>}
          </Card>
        );
      })}
    </ScrollView>
  );
}
