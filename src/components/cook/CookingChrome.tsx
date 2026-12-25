"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { forgetCooking, useCooking } from "@/lib/cooking";

// The cooking screen has its own bar along the bottom, so the app's header and
// tabs step aside there.
export function HideWhenCooking({ children }: { children: React.ReactNode }) {
  return usePathname() === "/cook" ? null : <>{children}</>;
}

// On every other page, the way back to what's cooking: which recipe and which
// step, sitting just above the tabs.
export function CookingReturn() {
  const path = usePathname();
  const { items, open } = useCooking();

  useEffect(() => {
    if (path === "/login") forgetCooking();
  }, [path]);

  if (!items.length || path === "/cook" || path === "/login") return null;
  const g = items.find((x) => x.id === open) ?? items[0];
  const where = g.total && g.stepNo ? `step ${g.stepNo} of ${g.total}` : "not started";
  return (
    <Link
      href="/cook"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2.5 rounded-full bg-go py-2.5 pl-4 pr-4 text-sm font-semibold text-paper shadow-[var(--shadow-sheet)] sm:bottom-5 sm:left-auto sm:right-5 sm:translate-x-0"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-amber" aria-hidden />
      <span className="min-w-0 truncate">Cooking: {g.title}</span>
      <span className="shrink-0 font-medium tabular-nums opacity-90">{where}</span>
      {items.length > 1 && <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--paper)_22%,transparent)] px-2 py-0.5 text-xs tabular-nums">+{items.length - 1}</span>}
    </Link>
  );
}
