"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { RETURN_KEY } from "@/lib/library-return";

// "Recipes" back link that returns to the exact library view you came from
// (search, filters, Show more, scroll), not a fresh library.
export function LibraryBackLink() {
  const router = useRouter();

  const goBack = (e: React.MouseEvent) => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? "null") as { url?: string } | null;
      if (saved?.url?.startsWith("/recipes")) {
        e.preventDefault();
        router.push(saved.url, { scroll: false });
      }
    } catch {
      // storage unavailable; fall through to the plain link
    }
  };

  return (
    <Link href="/recipes" onClick={goBack} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-[0.65rem] pl-1 pr-3 text-sm font-medium text-ink2 hover:text-ink">
      <Icon name="left" size={18} /> Recipes
    </Link>
  );
}
