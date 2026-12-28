import { NextResponse, type NextRequest } from "next/server";
import { currentSession } from "@/lib/session";
import { krogerConfigured, krogerFinishSignIn } from "@/lib/shop/kroger";

// Fred Meyer sends the shopper back here after they sign in.
export async function GET(req: NextRequest) {
  const session = await currentSession();
  const [state, path] = (req.cookies.get("kroger_state")?.value ?? "").split("|");
  const home = new URL(/^\/shop\/\d{4}-\d{2}-\d{2}$/.test(path ?? "") ? path : "/today", req.nextUrl.origin);
  const fail = (why: string) => {
    home.searchParams.set("fm", why);
    const res = NextResponse.redirect(home);
    res.cookies.delete({ name: "kroger_state", path: "/api/kroger" });
    return res;
  };
  if (!session || session.household !== "leber" || !krogerConfigured()) return fail("off");
  const code = req.nextUrl.searchParams.get("code");
  if (!code || !state || req.nextUrl.searchParams.get("state") !== state) return fail("cancelled");
  try {
    await krogerFinishSignIn(session.household, code, req.nextUrl.origin);
  } catch {
    return fail("failed");
  }
  return fail("connected");
}
