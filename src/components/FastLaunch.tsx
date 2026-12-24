"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const tell = (message: "save" | "forget") => {
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage(message)).catch(() => {});
};

// The page's half of public/sw.js, which opens the app from a copy kept on the
// phone. Phones and tablets only; a desktop browser gains nothing from it.
export function FastLaunch() {
  const router = useRouter();
  const signedOut = usePathname() === "/login";

  // Opened from the saved copy: bring it up to date in place. With no signal the
  // copy stays up, since a refresh that fails would replace it with an error.
  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute("data-saved-copy")) return;
    html.removeAttribute("data-saved-copy");
    const refresh = () => router.refresh();
    if (navigator.onLine) refresh();
    else window.addEventListener("online", refresh, { once: true });
  }, [router]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    if (!matchMedia("(pointer: coarse)").matches) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});

    if (signedOut) {
      tell("forget");
      return;
    }
    // Save once things settle, and again on the way out so edits are in the copy.
    const timer = setTimeout(() => tell("save"), 3000);
    const onHide = () => {
      if (document.visibilityState === "hidden") tell("save");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [signedOut]);

  return null;
}
