import { requireSession } from "@/lib/session";
import { Hero } from "@/components/dashboard";
import { TwoFactorSetup } from "./two-factor-setup";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireSession();
  return (
    <>
      <Hero
        eyebrow="Settings"
        title={session.user.name}
        body={`${session.user.email} · ${(session.user.role as string).replaceAll("_", " ")}`}
      />
      <div className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
        <h2 className="text-lg font-semibold text-zinc-50">
          Two-factor authentication
        </h2>
        <div className="mt-4">
          <TwoFactorSetup enabled={session.user.twoFactorEnabled ?? false} />
        </div>
      </div>
    </>
  );
}
