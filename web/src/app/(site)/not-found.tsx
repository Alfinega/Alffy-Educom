import Link from "next/link";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";

export default function SiteNotFound() {
  return (
    <div className="mx-auto max-w-6xl px-5">
      <ErrorScreen code="Error 404" title="We couldn't find that page"
        actions={<><Link href="/" className="btn">Go to the home page</Link><BackButton fallback="/" /><Link href="/contact" className="btn-secondary">Contact us</Link></>}>
        <p>The link may be old or mistyped, or the page has moved.</p>
      </ErrorScreen>
    </div>
  );
}
