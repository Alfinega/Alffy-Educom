import { useEffect, useState } from "react";
import { Linking, Platform, ScrollView, Share, Text, View } from "react-native";
import type { AppTwoStepDone, AppTwoStepSetup } from "@educom/brain/app";
import { useStore } from "../store";
import { Button, Card, Field, H1, H2, Muted, Row, type Colors } from "../ui";

/** Copies on desktop (web view); on a phone opens the share sheet, which has "Copy". */
async function copyOrShare(text: string): Promise<string> {
  if (Platform.OS === "web") {
    try {
      await (globalThis.navigator as Navigator | undefined)?.clipboard?.writeText(text);
      return "Copied.";
    } catch {
      return "Couldn't copy. Select the text and copy it instead.";
    }
  }
  await Share.share({ message: text }).catch(() => null);
  return "";
}

/** The QR code drawn with plain views (no QR library or native module needed, so it ships as an over-the-air update). */
function Qr({ rows, size = 220 }: { rows: string[]; size?: number }) {
  const n = rows.length + 8; // 4-module quiet zone each side
  const cell = Math.floor(size / n);
  const px = cell * n;
  return (
    <View accessibilityLabel="QR code for your authenticator app" style={{ width: px, height: px, backgroundColor: "#fff", padding: cell * 4, borderRadius: 8 }}>
      {rows.map((r, y) => {
        const spans: [number, number][] = [];
        for (let x = 0; x < r.length; x++) {
          if (r[x] !== "1") continue;
          let end = x;
          while (end + 1 < r.length && r[end + 1] === "1") end++;
          spans.push([x, end - x + 1]);
          x = end;
        }
        return (
          <View key={y} style={{ height: cell, width: r.length * cell }}>
            {spans.map(([x, w]) => <View key={x} style={{ position: "absolute", left: x * cell, width: w * cell, height: cell, backgroundColor: "#000" }} />)}
          </View>
        );
      })}
    </View>
  );
}

/** First-time two-step sign-in setup, entirely in the app: add the key, confirm a code, keep the backup codes. */
export function TwoStep({ c, onClose }: { c: Colors; onClose(): void }) {
  const store = useStore();
  const [setup, setSetup] = useState<AppTwoStepSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const phone = Platform.OS !== "web";

  async function load(path: "two-step/start" | "two-step/new-key") {
    setError(null); setBusy(true);
    try {
      setSetup(await store.call<AppTwoStepSetup>(path));
      if (path === "two-step/new-key") setInfo("New key made. Delete any older EDUCOM entry in your authenticator app, then add this one.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start setup.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { if (store.online) load("two-step/start"); }, [store.online]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm() {
    setError(null); setInfo(null); setBusy(true);
    try {
      const r = await store.call<AppTwoStepDone>("two-step/confirm", { code: code.replace(/\s/g, ""), password: setup?.needsPassword ? password : undefined });
      setCodes(r.backupCodes);
      await store.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  }

  async function openAuthenticator() {
    if (!setup) return;
    try {
      await Linking.openURL(setup.uri);
    } catch {
      setError("No authenticator app opened. Install Google Authenticator or Microsoft Authenticator, then try again, or add the key by hand.");
    }
  }

  const header = (
    <Row style={{ justifyContent: "space-between" }}>
      <H1 c={c}>Two-step sign-in</H1>
      {!codes ? <Button c={c} small kind="secondary" label="Close" onPress={onClose} /> : null}
    </Row>
  );

  if (codes) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        {header}
        <Card c={c} style={{ backgroundColor: c.okBg }}><Text style={{ color: c.okFg, fontWeight: "700" }}>Two-step sign-in is on.</Text></Card>
        <Card c={c}>
          <H2 c={c}>Save your backup codes</H2>
          <Muted c={c}>Each one opens your account once if you lose your phone. Keep them somewhere safe, away from your phone. They won't be shown again here.</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {codes.map((x) => <Text key={x} selectable style={{ color: c.fg, fontFamily: Platform.select({ android: "monospace", default: "monospace" }), fontSize: 16, width: 130 }}>{x}</Text>)}
          </View>
          <Row style={{ marginTop: 8 }}>
            <Button c={c} small kind="secondary" label={phone ? "Share or copy codes" : "Copy codes"} onPress={async () => setInfo(await copyOrShare(`EDUCOM backup codes (${setup?.account ?? ""}):\n${codes.join("\n")}`) || null)} />
          </Row>
          {info ? <Muted c={c}>{info}</Muted> : null}
        </Card>
        <Button c={c} label="I've saved them" onPress={onClose} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      {header}
      <Muted c={c}>Each time you sign in, EDUCOM will also ask for a 6-digit code from an authenticator app, so a stolen password alone can't open your account. EDUCOM never sends codes by SMS or email.</Muted>
      {!store.online ? <Card c={c} style={{ backgroundColor: c.warnBg }}><Text style={{ color: c.warnFg }}>Setting this up needs internet. It will start once you're back online.</Text></Card> : null}
      {setup ? (
        <>
          <Card c={c}>
            <H2 c={c}>1. Add EDUCOM to your authenticator app</H2>
            {phone ? (
              <>
                <Muted c={c}>Install Google Authenticator, Microsoft Authenticator or Authy if you haven't, then tap:</Muted>
                <Button c={c} label="Add to my authenticator app" onPress={openAuthenticator} />
                <Muted c={c}>Using an authenticator on another phone? Scan this QR code with it:</Muted>
              </>
            ) : (
              <Muted c={c}>Open Google Authenticator, Microsoft Authenticator or Authy on your phone, tap add (+), and scan this QR code.</Muted>
            )}
            <View style={{ alignItems: "center", marginVertical: 6 }}><Qr rows={setup.qr} /></View>
            <Muted c={c}>Can't scan it? Choose "Enter a setup key", pick "Time based", and type or paste this key:</Muted>
            <Text selectable accessibilityLabel="Setup key" style={{ color: c.fg, fontFamily: "monospace", fontSize: 17, letterSpacing: 1, backgroundColor: c.field, borderColor: c.line, borderWidth: 1, borderRadius: 10, padding: 10 }}>
              {setup.key.match(/.{1,4}/g)?.join(" ")}
            </Text>
            <Row>
              <Button c={c} small kind="secondary" label={phone ? "Share or copy key" : "Copy key"} onPress={async () => setInfo(await copyOrShare(setup.key) || null)} />
            </Row>
            <Muted c={c} style={{ fontSize: 12 }}>Account: {setup.account} · Issuer: {setup.issuer}</Muted>
          </Card>
          <Card c={c}>
            <H2 c={c}>2. Type the 6-digit code it shows for EDUCOM</H2>
            <Field c={c} value={code} onChangeText={setCode} placeholder="123 456" keyboardType="number-pad" maxLength={7} accessibilityLabel="Code from your authenticator app" onSubmitEditing={setup.needsPassword ? undefined : confirm} />
            {setup.needsPassword ? <Field c={c} value={password} onChangeText={setPassword} placeholder="Your EDUCOM password" secureTextEntry autoComplete="password" accessibilityLabel="Your password" onSubmitEditing={confirm} /> : null}
            <Button c={c} label="Confirm and turn on" onPress={confirm} busy={busy} disabled={!store.online || code.replace(/\s/g, "").length !== 6} />
          </Card>
          <Card c={c}>
            <Muted c={c}>Code not accepted? Make sure your phone sets its time automatically. If EDUCOM is in your authenticator more than once from an earlier try, delete the old entries, or get a new key and add it again.</Muted>
            <Row><Button c={c} small kind="secondary" label="Get a new key" disabled={!store.online || busy} onPress={() => load("two-step/new-key")} /></Row>
          </Card>
        </>
      ) : store.online && !error ? <Muted c={c}>Getting your key…</Muted> : null}
      {error ? <Text style={{ color: c.errFg, backgroundColor: c.errBg, padding: 10, borderRadius: 10 }} accessibilityLiveRegion="polite">{error}</Text> : null}
      {info ? <Text style={{ color: c.okFg, backgroundColor: c.okBg, padding: 10, borderRadius: 10 }} accessibilityLiveRegion="polite">{info}</Text> : null}
      {!setup && error && store.online ? <Button c={c} kind="secondary" label="Try again" onPress={() => load("two-step/start")} /> : null}
    </ScrollView>
  );
}
