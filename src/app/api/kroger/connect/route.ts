import { NextResponse, type NextRequest } from "next/server";
import { currentSession } from "@/lib/session";
import { krogerAuthorizeUrl, krogerConfigured } from "@/lib/shop/kroger";

// Start signing in to Fred Meyer, so the app can add to that account's cart.
export async function GET(req: NextRequest) {
  const session = await currentSession();
  const back = req.nextUrl.searchParams.get("back") ?? "";
  const home = new URL(/^\/shop\/\d{4}-\d{2}-\d{2}$/.test(back) ? back : "/today", req.nextUrl.origin);
  if (!session || session.household !== "leber" || !krogerConfigured()) return NextResponse.redirect(home);

  const state = crypto.randomUUID();
  const res = NextResponse.redirect(krogerAuthorizeUrl(req.nextUrl.origin, state));
  res.cookies.set("kroger_state", `${state}|${home.pathname}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/kroger" });
  return res;
}
