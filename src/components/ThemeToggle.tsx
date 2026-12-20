"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";

// A row in the account menu. The menu only mounts after a tap, so reading the
// current theme from the DOM here is safe.
export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
    setDark(next);
  };

  return (
    <button type="button" onClick={toggle} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-rule2">
      <Icon name={dark ? "today" : "moon"} className="text-ink2" />
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}
