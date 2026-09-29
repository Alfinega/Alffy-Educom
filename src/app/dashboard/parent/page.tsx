import { requireSession } from "@/lib/session";
import { ComingSoon } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function ParentDashboard() {
  const session = await requireSession(["parent"]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Welcome, {session.user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Your children&apos;s schooling, fees and consents.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ComingSoon
          title="My children"
          body="Linked student profiles with progress summaries — arrives with enrolment and guardian linking."
        />
        <ComingSoon
          title="Fees & payments"
          body="Invoices, receipts and payment history — arrives with fees & billing."
        />
        <ComingSoon
          title="Consents"
          body="Enrolment, data-privacy and media consents to review and sign — arrives with enrolment."
        />
        <ComingSoon
          title="Messages"
          body="Direct line to teachers and school admins — arrives with communication."
        />
      </div>
    </>
  );
}
