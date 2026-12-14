import Link from "next/link";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";

/** A record that doesn't exist, or isn't in the school you're signed in to. */
export default function AppNotFound() {
  return (
    <ErrorScreen code="Error 404" title="We couldn't find that"
      actions={<><Link href="/dashboard" className="btn">Go to dashboard</Link><BackButton fallback="/dashboard" /></>}>
      <p>It may have been deleted or moved, or it belongs to a different school. If you work in more than one school, switch school and try again.</p>
    </ErrorScreen>
  );
}
