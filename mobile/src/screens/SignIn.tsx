import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { loginSchema } from "@educom/brain/schemas";
import { useStore } from "../store";
import { Button, Field, H1, Muted, type Colors } from "../ui";
import { BrandLogo } from "../brand";

export function SignIn({ c }: { c: Colors }) {
  const store = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [promptNo, setPromptNo] = useState<number | null>(null);

  // Waiting for "Is it you?" to be answered on another device.
  useEffect(() => {
    if (promptNo === null) return;
    let stop = false;
    const t = setInterval(async () => {
      try {
        const st = await store.promptStatus();
        if (stop) return;
        if (st === "approved") { stop = true; clearInterval(t); await store.finishPrompt(); }
        else if (st === "denied") { setPromptNo(null); setError("The sign-in was refused on your other device (or the wrong number was tapped). If it was you, try again."); }
        else if (st === "expired" || st === "none" || st === "used") { setPromptNo(null); setError("No answer in 2 minutes. Try again, or use a code."); }
      } catch (e) {
        setPromptNo(null); setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      }
    }, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [promptNo, store]);

  async function askOtherDevice() {
    setError(null);
    if (!store.online) { setError("You're offline. Connect to the internet to sign in."); return; }
    setBusy(true);
    try { setPromptNo((await store.startPrompt()).number); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't send a prompt."); }
    finally { setBusy(false); }
  }

  async function submit() {
    setError(null);
    if (!store.online) { setError("You're offline. Connect to the internet to sign in."); return; }
    setBusy(true);
    try {
      if (store.needsCode) { setError(await store.verifyCode(code.trim())); return; }
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details."); return; }
      setError(await store.signIn(parsed.data.email, parsed.data.password));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, maxWidth: 460, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", gap: 10, marginBottom: 12 }}><BrandLogo size={72} /><Text style={{ color: c.accent, fontSize: 30, fontWeight: "800", letterSpacing: 2, textAlign: "center" }}>EDUCOM</Text></View>
        <H1 c={c}>{store.needsCode ? "Enter your authenticator code" : "Sign in"}</H1>
        <Muted c={c}>{store.needsCode ? "Open your authenticator app, or use one of your backup codes." : "Use the same email and password as the EDUCOM website."}</Muted>
        {store.needsCode && promptNo !== null ? (
          <View style={{ alignItems: "center", gap: 10, paddingVertical: 12 }} accessibilityLiveRegion="polite">
            <Text style={{ color: c.fg, textAlign: "center" }}>Open EDUCOM on a phone or computer where you're already signed in, and tap this number:</Text>
            <Text style={{ color: c.accent, fontSize: 64, fontWeight: "800" }} accessibilityLabel={`Number ${promptNo}`}>{promptNo}</Text>
            <Muted c={c}>Waiting for your answer…</Muted>
            <Button c={c} small kind="secondary" label="Use a code instead" onPress={() => setPromptNo(null)} />
          </View>
        ) : store.needsCode ? (
          <Field c={c} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" autoFocus onSubmitEditing={submit} accessibilityLabel="Authenticator code" />
        ) : (
          <>
            <Field c={c} value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" accessibilityLabel="Email" />
            <Field c={c} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoComplete="password" onSubmitEditing={submit} accessibilityLabel="Password" />
          </>
        )}
        {error ? <Text style={{ color: c.errFg, backgroundColor: c.errBg, padding: 10, borderRadius: 10 }} accessibilityLiveRegion="polite">{error}</Text> : null}
        {promptNo === null ? <Button c={c} label={store.needsCode ? "Verify" : "Sign in"} onPress={submit} busy={busy} /> : null}
        {store.needsCode && promptNo === null ? <Button c={c} kind="secondary" label="Get a prompt on my other device" onPress={askOtherDevice} disabled={busy} /> : null}
        {store.needsCode ? <Button c={c} kind="secondary" label="Back" onPress={() => { store.cancelCode(); setCode(""); setPromptNo(null); setError(null); }} /> : null}
        <View style={{ height: 24 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
