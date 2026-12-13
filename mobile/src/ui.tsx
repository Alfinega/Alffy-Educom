import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useColorScheme, type TextInputProps } from "react-native";
import { ACCENTS } from "@educom/brain/theme";

export const ACCENT = ACCENTS[0].swatch;

export type Colors = { bg: string; card: string; fg: string; muted: string; line: string; field: string; accent: string; warnBg: string; warnFg: string; okBg: string; okFg: string; errBg: string; errFg: string };

export function useColors(): Colors {
  const dark = useColorScheme() === "dark";
  return dark
    ? { bg: "#0f1412", card: "#161d1a", fg: "#e8efe9", muted: "#9aa8a0", line: "#26312c", field: "#1a211e", accent: "#3fa877", warnBg: "#3a2e10", warnFg: "#f3d68a", okBg: "#123323", okFg: "#9fe2bf", errBg: "#3b1616", errFg: "#f2b8b5" }
    : { bg: "#f6f8f7", card: "#ffffff", fg: "#13201a", muted: "#5b6b62", line: "#dfe6e2", field: "#ffffff", accent: ACCENT, warnBg: "#fdf3d8", warnFg: "#6b4a00", okBg: "#e2f4ea", okFg: "#0f5132", errBg: "#fde7e7", errFg: "#8c1d18" };
}

export function Card({ c, children, style }: { c: Colors; children: ReactNode; style?: object }) {
  return <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }, style]}>{children}</View>;
}

export function H1({ c, children }: { c: Colors; children: ReactNode }) {
  return <Text style={[s.h1, { color: c.fg }]}>{children}</Text>;
}

export function H2({ c, children }: { c: Colors; children: ReactNode }) {
  return <Text style={[s.h2, { color: c.fg }]}>{children}</Text>;
}

export function Muted({ c, children, style }: { c: Colors; children: ReactNode; style?: object }) {
  return <Text style={[{ color: c.muted, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>;
}

export function Button({ c, label, onPress, disabled, busy, kind = "primary", small }: { c: Colors; label: string; onPress(): void; disabled?: boolean; busy?: boolean; kind?: "primary" | "secondary" | "danger"; small?: boolean }) {
  const primary = kind === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        small ? s.btnSmall : s.btn,
        primary ? { backgroundColor: c.accent } : { backgroundColor: "transparent", borderWidth: 1.5, borderColor: kind === "danger" ? c.errFg : c.line },
        { opacity: disabled ? 0.45 : pressed || busy ? 0.75 : 1 },
      ]}>
      {busy ? <ActivityIndicator color={primary ? "#fff" : c.fg} /> : <Text style={[s.btnText, { color: primary ? "#fff" : kind === "danger" ? c.errFg : c.fg }, small && { fontSize: 14 }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ c, ...props }: { c: Colors } & TextInputProps) {
  return <TextInput placeholderTextColor={c.muted} {...props} style={[s.input, { backgroundColor: c.field, color: c.fg, borderColor: c.line }, props.style]} />;
}

export function Stat({ c, label, value }: { c: Colors; label: string; value: string }) {
  return (
    <View style={[s.stat, { backgroundColor: c.card, borderColor: c.line }]}>
      <Text style={{ color: c.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</Text>
      <Text style={{ color: c.fg, fontSize: 24, fontWeight: "700", marginTop: 2 }}>{value}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, style]}>{children}</View>;
}

export function Pill({ c, text, tone = "plain" }: { c: Colors; text: string; tone?: "plain" | "ok" | "warn" | "error" }) {
  const map = { plain: [c.line, c.fg], ok: [c.okBg, c.okFg], warn: [c.warnBg, c.warnFg], error: [c.errBg, c.errFg] } as const;
  return <Text style={[s.pill, { backgroundColor: map[tone][0], color: map[tone][1] }]}>{text}</Text>;
}

export const formatUGX = (n: number) => `UGX ${Math.round(n).toLocaleString("en-GB")}`;
export const timeAgo = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  h1: { fontSize: 24, fontWeight: "800" },
  h2: { fontSize: 17, fontWeight: "700" },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", minHeight: 48 },
  btnSmall: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", minHeight: 40 },
  btnText: { fontWeight: "700", fontSize: 16 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, minHeight: 48 },
  stat: { flexGrow: 1, flexBasis: "45%", borderWidth: 1, borderRadius: 14, padding: 12 },
  pill: { fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
});
