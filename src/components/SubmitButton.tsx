"use client";

import { useFormStatus } from "react-dom";

// A form's button that says so while its action runs, so a tap never looks ignored.
export function SubmitButton({ children, busy = "Saving…", className = "btn" }: { children: React.ReactNode; busy?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending}>
      {pending ? busy : children}
    </button>
  );
}
