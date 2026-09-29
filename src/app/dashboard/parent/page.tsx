import { requireSession } from "@/lib/session";
import { ComingSoon, Hero } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function ParentDashboard() {
  const session = await requireSession(["parent"]);
  return (
    <>
      <Hero
        eyebrow="Family"
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body="Your children's schooling, fees and consents — at a glance."
        badge="Guardian account"
      />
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
