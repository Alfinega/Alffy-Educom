import { ScrollView, Text, View } from "react-native";
import type { AppChild } from "@educom/brain/app";
import { useStore } from "../store";
import { Button, Card, H1, H2, Muted, Pill, Row, Stat, formatUGX, timeAgo, type Colors } from "../ui";
import type { Nav } from "../nav";

const kampala = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export function Home({ c, nav }: { c: Colors; nav: Nav }) {
  const { snap, online } = useStore();
  if (!snap) return null;
  const first = snap.user.name.split(" ")[0];
  const todayLessons = snap.timetable.filter((l) => l.day === snap.weekday);
  const toTake = snap.registers.filter((r) => r.students.length && Object.keys(r.today).length < r.students.length);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <View>
        <H1 c={c}>Hello, {first}</H1>
        <Muted c={c}>{snap.school.name}{snap.term ? ` · ${snap.term.name}, ${snap.term.year}` : ""}</Muted>
        <Muted c={c}>{snap.roles.join(", ")}</Muted>
      </View>

      {snap.mustFinishOnWeb ? (
        <Card c={c} style={{ backgroundColor: c.warnBg }}>
          <Text style={{ color: c.warnFg, fontWeight: "700" }}>{snap.mustFinishOnWeb}</Text>
          <Button c={c} small label={online ? "Open account settings" : "Needs internet"} disabled={!online} onPress={() => nav.web("/account", "Account")} />
        </Card>
      ) : null}
      {snap.twoStep?.mustSetUp ? (
        <Card c={c} style={{ backgroundColor: c.warnBg }}>
          <Text style={{ color: c.warnFg, fontWeight: "700" }}>Your role needs two-step sign-in. Set it up now with an authenticator app; it takes a minute.</Text>
          <Button c={c} small label={online ? "Set up two-step sign-in" : "Needs internet"} disabled={!online} onPress={nav.twoStep} />
        </Card>
      ) : null}
      {snap.readOnly ? <Card c={c} style={{ backgroundColor: c.warnBg }}><Text style={{ color: c.warnFg }}>{snap.readOnly}</Text></Card> : null}
      {snap.warnings.map((w) => <Card key={w} c={c} style={{ backgroundColor: c.warnBg }}><Text style={{ color: c.warnFg }}>{w}</Text></Card>)}

      {snap.onlineClasses?.length ? (
        <Card c={c}>
          <H2 c={c}>{snap.onlineClasses.some((o) => o.status === "live") ? "Online class live now" : "Online classes coming up"}</H2>
          {snap.onlineClasses.map((o) => (
            <View key={o.id} style={{ gap: 4 }}>
              <Row>{o.status === "live" ? <Pill c={c} tone="warn" text="Live now" /> : <Muted c={c}>{kampala(o.startsAt)}</Muted>}<Text style={{ color: c.fg, fontWeight: "600", flexShrink: 1 }}>{o.title}</Text></Row>
              <Muted c={c}>{o.subject} · {o.audience} · {o.minutes} min</Muted>
              {o.status === "live" ? <Button c={c} small label={online ? "Join the lesson" : "Live lessons need internet"} disabled={!online} onPress={() => nav.web(`/online-classes/${o.id}`, o.title)} /> : null}
            </View>
          ))}
        </Card>
      ) : null}
      {snap.summary.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{snap.summary.map((x) => <Stat key={x.label} c={c} label={x.label} value={x.value} />)}</View> : null}

      {toTake.length ? (
        <Card c={c}>
          <H2 c={c}>Registers to take today</H2>
          {toTake.slice(0, 5).map((r) => (
            <Row key={r.streamId} style={{ justifyContent: "space-between" }}>
              <Text style={{ color: c.fg }}>{r.label}</Text>
              <Muted c={c}>{Object.keys(r.today).length}/{r.students.length} marked</Muted>
            </Row>
          ))}
          <Button c={c} small label="Open attendance" onPress={() => nav.tab("attendance")} />
        </Card>
      ) : null}

      {todayLessons.length ? (
        <Card c={c}>
          <H2 c={c}>Your lessons today</H2>
          {todayLessons.map((l) => (
            <Row key={`${l.day}-${l.period}-${l.stream}`}>
              <Text style={{ color: c.muted, width: 52 }}>{l.time}</Text>
              <Text style={{ color: c.fg, flex: 1 }}>{l.subject} · {l.stream}{l.room ? ` · ${l.room}` : ""}</Text>
            </Row>
          ))}
        </Card>
      ) : snap.timetable.length && !snap.weekday ? <Card c={c}><Muted c={c}>No lessons today. It's the weekend.</Muted></Card> : null}

      {snap.children.map((k) => <ChildCard key={k.id} c={c} k={k} weekday={snap.weekday} nav={nav} online={online} />)}
      {snap.roles.some((r) => r.startsWith("Parent")) && !snap.children.length ? <Card c={c}><Muted c={c}>No children are linked to your account yet. Ask the school office to link you.</Muted></Card> : null}

      {snap.announcements.length ? (
        <Card c={c}>
          <Row style={{ justifyContent: "space-between" }}><H2 c={c}>Latest from school</H2><Text style={{ color: c.accent, fontWeight: "600" }} onPress={() => nav.tab("news")}>All</Text></Row>
          {snap.announcements.slice(0, 3).map((a) => (
            <View key={a.id} style={{ gap: 2 }}>
              <Row><Text style={{ color: c.fg, fontWeight: "600", flexShrink: 1 }}>{a.title}</Text>{a.id.startsWith("pending-") ? <Pill c={c} tone="warn" text="Waiting to sync" /> : null}</Row>
              <Muted c={c}>{a.body.slice(0, 140)}{a.body.length > 140 ? "…" : ""} · {timeAgo(a.createdAt)}</Muted>
            </View>
          ))}
        </Card>
      ) : null}
      <Muted c={c} style={{ textAlign: "center", fontSize: 12 }}>Updated {timeAgo(snap.at)}{DAY[snap.weekday] ? ` · ${DAY[snap.weekday]}` : ""}</Muted>
    </ScrollView>
  );
}

function ChildCard({ c, k, weekday, nav, online }: { c: Colors; k: AppChild; weekday: number; nav: Nav; online: boolean }) {
  const lessons = k.lessons.filter((l) => l.day === weekday);
  return (
    <Card c={c}>
      <H2 c={c}>{k.name}</H2>
      <Muted c={c}>{k.stream ?? "Not enrolled this year"} · {k.studentNo}</Muted>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={{ color: c.fg }}>Attendance this term</Text>
        <Text style={{ color: c.fg, fontWeight: "700" }}>{k.attendancePct == null ? "No records" : `${k.attendancePct}%`}</Text>
      </Row>
      {k.lastMark ? <Muted c={c}>Last marked {k.lastMark.date}: {k.lastMark.status}</Muted> : null}
      {k.absentDays.length ? <Muted c={c}>Days absent: {k.absentDays.slice(0, 6).join(", ")}</Muted> : null}
      {k.fees ? (
        <View style={{ gap: 2, marginTop: 4 }}>
          <Row style={{ justifyContent: "space-between" }}><Text style={{ color: c.fg }}>School fees</Text><Pill c={c} text={k.fees.status} tone={k.fees.balance <= 0 ? "ok" : "warn"} /></Row>
          <Text style={{ color: c.fg, fontSize: 20, fontWeight: "700" }}>{formatUGX(Math.max(0, k.fees.balance))} <Text style={{ fontSize: 14, fontWeight: "400", color: c.muted }}>to pay</Text></Text>
          <Muted c={c}>Pay by MTN MoMo or Airtel Money with invoice {k.fees.number}.</Muted>
        </View>
      ) : null}
      {lessons.length ? (
        <View style={{ gap: 2, marginTop: 4 }}>
          <Text style={{ color: c.fg, fontWeight: "600" }}>Today's lessons</Text>
          {lessons.map((l) => <Muted key={`${l.period}`} c={c}>{l.time} {l.subject}{l.room ? ` · ${l.room}` : ""}</Muted>)}
        </View>
      ) : null}
      {k.results.length ? (
        <View style={{ gap: 2, marginTop: 4 }}>
          <Text style={{ color: c.fg, fontWeight: "600" }}>Latest results</Text>
          {k.results.map((g) => <Row key={g.subject} style={{ justifyContent: "space-between" }}><Muted c={c}>{g.subject}</Muted><Text style={{ color: c.fg, fontWeight: "600" }}>{g.total ?? "–"}{g.grade ? ` (${g.grade})` : ""}</Text></Row>)}
        </View>
      ) : null}
      {k.due.length ? (
        <View style={{ gap: 2, marginTop: 4 }}>
          <Text style={{ color: c.fg, fontWeight: "600" }}>Coming up</Text>
          {k.due.map((d) => <Muted key={d.id} c={c}>Assignment: {d.title}, due {new Date(d.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</Muted>)}
        </View>
      ) : null}
      {k.reportPath ? <Button c={c} small kind="secondary" label={online ? "View report card" : "Report card needs internet"} disabled={!online} onPress={() => nav.web(k.reportPath!, `${k.name}: report card`)} /> : null}
    </Card>
  );
}
