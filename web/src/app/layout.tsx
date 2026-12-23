import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { ACCENT_COOKIE, MODE_COOKIE, parseAccent, parseMode } from "@/lib/theme";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";
import { I18nProvider } from "@/lib/i18n-client";
import { CLIENT_KEYS } from "@/lib/i18n-client-keys";
import { dirOf } from "@/lib/i18n-dict";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "EDUCOM", template: "%s · EDUCOM" },
  description: "EDUCOM school management: admissions, enrolment, grading, promotion and fees.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0f1311" }, { color: "#fafaf9" }] };

// "System" follows the device; this runs before paint so there's no flash of the wrong theme.
// The listener checks the mode each time, so switching to Device later (without a reload) also follows the device.
const SYSTEM_THEME = `(function(){try{var d=document.documentElement;var m=matchMedia('(prefers-color-scheme: dark)');var f=function(){if(d.dataset.mode==='system')d.dataset.theme=m.matches?'dark':'light'};f();m.addEventListener('change',f)}catch(e){}})()`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const jar = await cookies();
  const mode = parseMode(jar.get(MODE_COOKIE)?.value), accent = parseAccent(jar.get(ACCENT_COOKIE)?.value);
  const { t, locale } = await getT();
  const dict = locale === "en" ? {} : Object.fromEntries(CLIENT_KEYS.map((k) => [k, t(k)]).filter(([k, v]) => v !== k));
  return (
    <html lang={locale} dir={dirOf(locale)} data-mode={mode} data-theme={mode === "system" ? "light" : mode} data-accent={accent} suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME }} /></head>
      <body className="min-h-full"><I18nProvider dict={dict} loc={dateLocale(locale)}>{children}</I18nProvider></body>
    </html>
  );
}
