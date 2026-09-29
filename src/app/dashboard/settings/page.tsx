import { requireSession } from "@/lib/session";
import { Panel } from "@/components/dashboard";
import { TwoFactorSetup } from "./two-factor-setup";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireSession();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Settings
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {session.user.name} · {session.user.email} ·{" "}
          {(session.user.role as string).replaceAll("_", " ")}
        </p>
      </div>
      <Panel title="Two-factor authentication">
        <TwoFactorSetup
          enabled={session.user.twoFactorEnabled ?? false}
        />
      </Panel>
    </>
  );
}
