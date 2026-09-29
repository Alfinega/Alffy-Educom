export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ComingSoon({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-300 p-6 dark:border-zinc-700">
      <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {body}
      </p>
      <p className="mt-2 inline-block rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
        Coming with a later phase
      </p>
    </div>
  );
}

export function TwoFactorNudge() {
  return (
    <div className="rounded-2xl bg-amber-100 p-5 dark:bg-amber-950">
      <p className="font-semibold text-amber-900 dark:text-amber-200">
        Two-factor authentication is off
      </p>
      <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
        Privileged accounts must enroll a second factor.{" "}
        <a href="/dashboard/settings" className="underline">
          Enable it in settings
        </a>
        .
      </p>
    </div>
  );
}
