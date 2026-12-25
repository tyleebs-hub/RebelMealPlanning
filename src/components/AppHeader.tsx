import Link from "next/link";
import { tzFor, weekStartOfToday } from "@/lib/week";
import { isAuthConfigured } from "@/lib/auth";
import { currentSession } from "@/lib/session";
import { DesktopNav, TabBar, type NavItem } from "@/components/AppNav";
import { AccountMenu } from "@/components/AccountMenu";
import { CookingReturn, HideWhenCooking } from "@/components/cook/CookingChrome";

// Wordmark per household. Voting is Leber-only (see CLAUDE.md > Households).
const WORDMARK: Record<string, string> = {
  leber: "Leber Family Meals",
  mom: "DPZ Meals",
};

// Lives in the root layout so it stays put between pages. Signed out (the login
// page) it renders nothing.
export async function AppHeader() {
  const session = await currentSession();
  const signedIn = session?.household ?? null;
  if (!signedIn && isAuthConfigured()) return null;
  const household = signedIn ?? "leber";
  const wordmark = WORDMARK[household] ?? "Meals";

  const items: NavItem[] = [
    { key: "today", href: "/today", label: "Today" },
    { key: "week", href: "/week", label: "Week" },
    { key: "recipes", href: "/recipes", label: "Recipes" },
    { key: "grocery", href: `/week/${weekStartOfToday(tzFor(household))}/grocery`, label: "Grocery" },
    ...(household === "leber" ? [{ key: "vote", href: "/vote", label: "Vote" } as const] : []),
  ];

  return (
    <>
    <HideWhenCooking>
      <header className="sticky top-0 z-30 border-b border-rule2 bg-[color-mix(in_srgb,var(--paper)_88%,transparent)] pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label={`${wordmark}, home`}>
            <span className="flex h-8 w-8 items-center justify-center rounded-[0.65rem] bg-go" aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--paper)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 2v7c0 1.1.9 2 2 2h0a2 2 0 0 0 2-2V2M5 2v20M21 15V2a5 5 0 0 0-3 4.5V12a3 3 0 0 0 3 3zM18 22v-7" />
              </svg>
            </span>
            <span className="font-display text-[1.0625rem] font-bold tracking-tight">{wordmark}</span>
          </Link>
          <div className="flex items-center gap-1">
            <DesktopNav items={items} />
            <AccountMenu canSignOut={session?.who !== "charity"} />
          </div>
        </div>
      </header>
      <TabBar items={items} />
    </HideWhenCooking>
    <CookingReturn />
    </>
  );
}
