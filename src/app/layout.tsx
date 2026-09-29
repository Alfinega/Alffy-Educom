import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { ImpersonationBanner } from "@/components/impersonation-banner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Alffy Educom — Global Education Management",
  description:
    "Alffy Educom by Alffy Alfinega: the international education management system for every school, campus and curriculum.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api
    .getSession({ headers: await headers() })
    .catch(() => null);
  const impersonatedBy = (
    session?.session as { impersonatedBy?: string } | undefined
  )?.impersonatedBy;

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {impersonatedBy ? (
          <ImpersonationBanner subjectName={session!.user.name} />
        ) : null}
        {children}
      </body>
    </html>
  );
}
