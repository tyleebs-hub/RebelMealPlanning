"use client";

import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/logout/action";
import { Icon } from "@/components/Icon";
import { ThemeToggle } from "@/components/ThemeToggle";

export function AccountMenu({ canSignOut = true }: { canSignOut?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" className="icon-btn -mr-2" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="more" size={22} />
      </button>
      {open && (
        <div className="sheet-backdrop absolute right-0 top-full z-40 mt-1.5 w-48 rounded-2xl border border-rule2 bg-card p-1.5 shadow-[var(--shadow)]">
          <ThemeToggle />
          {canSignOut && <form action={logout}>
            <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-rule2">
              <Icon name="signout" className="text-ink2" />
              Sign out
            </button>
          </form>}
        </div>
      )}
    </div>
  );
}
