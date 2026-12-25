import { redirect } from "next/navigation";
import { currentSession } from "@/lib/session";
import { CookScreen } from "@/components/cook/CookScreen";

export const metadata = { title: "Cooking" };

// The recipes being cooked live on the phone, so the page itself is the same
// for everyone; the screen fills itself in once it's open.
export default async function CookPage() {
  if (!(await currentSession())) redirect("/login");
  return <CookScreen />;
}
