import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useColorScheme } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { loginSchema } from "@educom/brain/schemas";
import { ACCENTS } from "@educom/brain/theme";
import { API_URL, authClient } from "./auth-client";

const ACCENT = ACCENTS[0].swatch;

export default function App() {
  const dark = useColorScheme() === "dark";
  const c = dark ? { bg: "#0f1412", fg: "#e8efe9", muted: "#9aa8a0", field: "#1a211e" } : { bg: "#f6f8f7", fg: "#13201a", muted: "#5b6b62", field: "#ffffff" };
  const { data: session, isPending } = authClient.useSession();

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <StatusBar style={dark ? "light" : "dark"} />
        <Text style={[styles.brand, { color: ACCENT }]}>EDUCOM</Text>
        {isPending ? <ActivityIndicator color={ACCENT} /> : session ? <SignedIn c={c} name={session.user.name} email={session.user.email} /> : <SignIn c={c} />}
        <Text style={[styles.foot, { color: c.muted }]}>{API_URL}</Text>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

type Colors = { bg: string; fg: string; muted: string; field: string };

function SignIn({ c }: { c: Colors }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (needsCode) {
        const r = await authClient.twoFactor.verifyTotp({ code: code.trim() });
        if (r.error) setError(r.error.message ?? "That code didn't work.");
        return;
      }
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details."); return; }
      const r = await authClient.signIn.email(parsed.data);
      if (r.error) { setError(r.error.message ?? "Sign-in failed."); return; }
      // Accounts with two-step sign-in get asked for the authenticator code next.
      if (r.data && "twoFactorRedirect" in r.data && r.data.twoFactorRedirect) setNeedsCode(true);
    } finally {
      setBusy(false);
    }
  }

  const field = [styles.input, { backgroundColor: c.field, color: c.fg, borderColor: c.muted }];
  return (
    <View style={styles.card}>
      <Text style={[styles.title, { color: c.fg }]}>{needsCode ? "Enter your authenticator code" : "Sign in"}</Text>
      {needsCode ? (
        <TextInput style={field} value={code} onChangeText={setCode} placeholder="6-digit code" placeholderTextColor={c.muted} keyboardType="number-pad" autoFocus />
      ) : (
        <>
          <TextInput style={field} value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={c.muted} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
          <TextInput style={field} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={c.muted} secureTextEntry autoComplete="password" />
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={[styles.button, { backgroundColor: ACCENT, opacity: busy ? 0.6 : 1 }]} onPress={submit} disabled={busy}>
        <Text style={styles.buttonText}>{busy ? "Please wait…" : needsCode ? "Verify" : "Sign in"}</Text>
      </Pressable>
    </View>
  );
}

function SignedIn({ c, name, email }: { c: Colors; name: string; email: string }) {
  return (
    <View style={styles.card}>
      <Text style={[styles.title, { color: c.fg }]}>Welcome, {name}</Text>
      <Text style={{ color: c.muted }}>{email}</Text>
      <Pressable style={[styles.button, { backgroundColor: ACCENT }]} onPress={() => authClient.signOut()}>
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, justifyContent: "center", gap: 24 },
  brand: { fontSize: 28, fontWeight: "800", letterSpacing: 2, textAlign: "center" },
  card: { gap: 12 },
  title: { fontSize: 20, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  error: { color: "#b3261e" },
  button: { borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  foot: { textAlign: "center", fontSize: 12 },
});
