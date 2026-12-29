import { navFor } from "@/lib/nav";
import { Check } from "./check";
export default function Page() { return <Check groups={navFor(new Set(["learning.teach", "hr.self", "announce.view"]) as never, null)} />; }
