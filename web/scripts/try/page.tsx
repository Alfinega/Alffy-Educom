import { createRoot } from "react-dom/client";
import { Room } from "../../src/app/(app)/online-classes/[id]/room";
const q = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(<Room classId={q.get("c")!} host={q.get("host") === "1"} videoReady forChild={false} meeting={q.get("meeting") === "1"} />);
