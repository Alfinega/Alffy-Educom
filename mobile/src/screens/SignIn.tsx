import { useState } from "react";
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
        {store.needsCode ? (
          <Field c={c} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" autoFocus onSubmitEditing={submit} accessibilityLabel="Authenticator code" />
        ) : (
          <>
            <Field c={c} value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" accessibilityLabel="Email" />
            <Field c={c} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoComplete="password" onSubmitEditing={submit} accessibilityLabel="Password" />
          </>
        )}
        {error ? <Text style={{ color: c.errFg, backgroundColor: c.errBg, padding: 10, borderRadius: 10 }} accessibilityLiveRegion="polite">{error}</Text> : null}
        <Button c={c} label={store.needsCode ? "Verify" : "Sign in"} onPress={submit} busy={busy} />
        {store.needsCode ? <Button c={c} kind="secondary" label="Back" onPress={() => { store.cancelCode(); setCode(""); setError(null); }} /> : null}
        <View style={{ height: 24 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
