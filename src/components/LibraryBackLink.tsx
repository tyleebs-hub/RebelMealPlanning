"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RETURN_KEY } from "@/lib/library-return";

// "All recipes" link that returns to the exact library view you came from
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
    <Link href="/recipes" onClick={goBack} className="text-sm text-[var(--ink2)] transition-colors hover:text-[var(--ink)]">
      ← All recipes
    </Link>
  );
}
