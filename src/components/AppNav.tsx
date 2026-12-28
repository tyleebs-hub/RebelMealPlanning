"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";

export type NavItem = { key: "today" | "week" | "recipes" | "grocery" | "vote"; href: string; label: string };

function activeKey(path: string): NavItem["key"] | null {
  if (path.endsWith("/grocery") || path.startsWith("/shop/")) return "grocery";
  for (const k of ["today", "week", "recipes", "vote"] as const) {
    if (path === `/${k}` || path.startsWith(`/${k}/`)) return k;
  }
  return null;
}

export function DesktopNav({ items }: { items: NavItem[] }) {
  const active = activeKey(usePathname());
  return (
    <nav className="hidden items-center gap-0.5 sm:flex" aria-label="Main">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          aria-current={active === i.key ? "page" : undefined}
          className={`rounded-[0.65rem] px-3 py-2 text-sm font-medium transition-colors ${
            active === i.key ? "bg-go-soft text-[var(--teal-text)]" : "text-ink2 hover:bg-rule2 hover:text-ink"
          }`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

// Phones get thumb-reach tabs along the bottom instead of a cramped top row.
export function TabBar({ items }: { items: NavItem[] }) {
  const active = activeKey(usePathname());
  return (
    <nav
      aria-label="Main"
      className="tabbar fixed inset-x-0 bottom-0 z-30 border-t border-rule2 bg-[color-mix(in_srgb,var(--card)_94%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
    >
      <div className="flex h-16 items-stretch px-1">
        {items.map((i) => {
          const on = active === i.key;
          return (
            <Link
              key={i.key}
              href={i.href}
              aria-current={on ? "page" : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors ${on ? "text-go" : "text-ink2"}`}
            >
              <Icon name={i.key} size={23} />
              {i.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
