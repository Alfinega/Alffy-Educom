import Link from "next/link";

export default function Denied() {
  return (
    <div className="card mx-auto mt-12 max-w-md text-center">
      <h1 className="h1">No access</h1>
      <p className="muted mt-2">Your role at this school doesn&apos;t include this page. If you think it should, ask your Institution Admin.</p>
      <Link href="/" className="btn mt-4">Back to start</Link>
    </div>
  );
}
