"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useBatch } from "@/components/Batch";
import { Icon } from "@/components/Icon";
import { MAX_GOING, startCooking, useCooking } from "@/lib/cooking";

// Puts a recipe on the cooking screen at the batch size being read, and goes
// there. If it's already going, this is the way back to it.
export function StartCooking({ recipeId, title, initial = 1, className = "btn btn-primary" }: { recipeId: string; title: string; initial?: number; className?: string }) {
  const router = useRouter();
  const { mult } = useBatch(initial);
  const going = useCooking().items.some((g) => g.id === recipeId);
  const [full, setFull] = useState(false);

  if (full) {
    return (
      <p className="w-full rounded-2xl bg-rule2 px-4 py-3 text-sm">
        {MAX_GOING} recipes are already going. Finish one first, then start this one.{" "}
        <Link href="/cook" className="link font-semibold">See what&apos;s cooking</Link>
      </p>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (startCooking({ id: recipeId, title, mult })) router.push("/cook");
        else setFull(true);
      }}
    >
      <Icon name="today" size={18} /> {going ? "Keep cooking" : "Start cooking"}
    </button>
  );
}
