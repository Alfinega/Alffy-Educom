// Dark-only dashboard primitives (inspired by the IISCC reference:
// sidebar shell, hero card, icon-chip stat cards, violet accent).

export const ACCENT = "bg-violet-500 hover:bg-violet-400 text-white";

const ICONS: Record<string, React.ReactNode> = {
  users: (
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  ),
  building: (
    <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M12 10h.01M9 14h.01M15 14h.01M12 14h.01" />
  ),
  bolt: <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />,
  shield: (
    <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z" />
  ),
  clock: <path d="M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" />,
  book: (
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
  ),
  card: (
    <path d="M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm2 3h16" />
  ),
  chat: (
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" />
  ),
  gear: (
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  ),
  out: (
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  ),
  home: (
    <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Zm6 11v-8h6v8" />
  ),
  grad: (
    <path d="m22 10-10-5L2 10l10 5 10-5ZM6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 10v6" />
  ),
  heart: (
    <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3.4 1-4.5 2.5C10.9 4 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7 7-7Z" />
  ),
};

export function DashIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden
    >
      {ICONS[name] ?? ICONS.bolt}
    </svg>
  );
}

export function IconChip({ name }: { name: string }) {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30">
      <DashIcon name={name} />
    </span>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: string;
}) {
  return (
    <div className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold tracking-widest text-zinc-400 uppercase">
          {label}
        </p>
        <IconChip name={icon} />
      </div>
      <p className="mt-2 text-3xl font-bold tracking-tight text-zinc-50">
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs text-emerald-400">{sub}</p> : null}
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
    <section className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-50">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Hero({
  eyebrow,
  title,
  body,
  badge,
  action,
}: {
  eyebrow: string;
  title: string;
  body: string;
  badge?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-6 rounded-2xl bg-white/[0.04] p-8 ring-1 ring-white/10 md:flex-row md:items-center md:justify-between">
      <div>
        <p className="text-xs font-semibold tracking-widest text-violet-300 uppercase">
          {eyebrow}
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-zinc-50">
          {title}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">{body}</p>
        {badge ? (
          <span className="mt-4 inline-block rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-200 ring-1 ring-violet-500/30">
            {badge}
          </span>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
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
    <div className="rounded-2xl bg-white/[0.02] p-6 ring-1 ring-white/10 ring-dashed">
      <h3 className="font-semibold text-zinc-100">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-zinc-400">{body}</p>
      <p className="mt-3 inline-block rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-zinc-400">
        Coming with a later phase
      </p>
    </div>
  );
}

export function TwoFactorNudge() {
  return (
    <div className="rounded-2xl bg-amber-400/10 p-5 ring-1 ring-amber-400/30">
      <p className="font-semibold text-amber-200">
        Two-factor authentication is off
      </p>
      <p className="mt-1 text-sm text-amber-200/70">
        Privileged accounts must enroll a second factor.{" "}
        <a href="/dashboard/settings" className="underline">
          Enable it in settings
        </a>
        .
      </p>
    </div>
  );
}
