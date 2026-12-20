"use client";

import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";

// Open sheets, innermost last, so Escape closes only the top one.
const stack: string[] = [];

// The app's one dialog: slides up from the bottom on phones, centers on larger
// screens. Header and footer stay put while the body scrolls.
export function Sheet({
  title,
  subtitle,
  onClose,
  footer,
  tall,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  tall?: boolean; // hold full height, so the sheet doesn't jump as its contents change
  children: React.ReactNode;
}) {
  const id = useId();

  useEffect(() => {
    stack.push(id);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind stays still
    return () => {
      stack.splice(stack.indexOf(id), 1);
      document.body.style.overflow = before;
    };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === id) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  return createPortal(
    <div
      className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-[rgb(12_18_15/0.5)] sm:items-center sm:p-6"
      onClick={(e) => {
        e.stopPropagation(); // portals still bubble through the React tree
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet-panel flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-card sm:rounded-3xl ${tall ? "h-[90dvh]" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule2 py-3 pl-5 pr-3">
          <div className="min-w-0 py-1.5">
            <h2 className="section-title">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-ink2">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && (
          <div className="border-t border-rule2 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
