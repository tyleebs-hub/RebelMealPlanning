"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dayLabel, type Day } from "@/lib/week";
import { planChat, addChatMeal } from "@/app/week/[start]/ai-actions";
import type { ChatMessage } from "@/lib/ai/client";
import type { ChatMeal } from "@/lib/ai/validate";
import { RecipePreviewSheet } from "@/components/RecipePreviewSheet";

const EYEBROW = "font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink2)]";
const EXAMPLE = "Petite sirloin & Birds Eye veggies are on sale. Turn that into a couple dinners/lunches?";

type DisplayMsg = { role: "user" | "assistant"; content: string; suggestions?: ChatMeal[] };

export function PlanChat({ start }: { start: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<DisplayMsg[]>([]);
  const [input, setInput] = useState("");
  const [added, setAdded] = useState<Record<string, string>>({}); // key -> "adding" | "done"
  const [preview, setPreview] = useState<{ key: string; meal: ChatMeal } | null>(null);
  const [pending, startT] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, pending]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || pending) return;
    const next: DisplayMsg[] = [...messages, { role: "user", content: t }];
    setMessages(next);
    setInput("");
    startT(async () => {
      const history: ChatMessage[] = next.map((m) => ({ role: m.role, content: m.content }));
      const res = await planChat(start, history);
      setMessages((m) => [
        ...m,
        res.ok
          ? { role: "assistant", content: res.reply, suggestions: res.suggestions }
          : { role: "assistant", content: `⚠︎ ${res.error}` },
      ]);
    });
  };

  const add = (key: string, meal: ChatMeal) =>
    new Promise<void>((resolve) => {
      setAdded((a) => ({ ...a, [key]: "adding" }));
      startT(async () => {
        const res = await addChatMeal(start, meal);
        setAdded((a) => ({ ...a, [key]: res.ok ? "done" : "err" }));
        if (res.ok) router.refresh();
        resolve();
      });
    });

  const where = (s: ChatMeal) => `${dayLabel(s.day as Day)} ${s.meal}${s.multiplier > 1 ? ` ×${s.multiplier}` : ""}`;

  return (
    <section className="mt-8 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--card)]">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
        <span>
          <span className={EYEBROW}>Meal ideas</span>
          <span className="mt-0.5 block text-sm text-[var(--ink2)]">Brainstorm with what&apos;s on sale or in the fridge, then preview and add ideas with a tap.</span>
        </span>
        <span aria-hidden className="text-[var(--ink2)]">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="border-t border-[var(--rule)]">
          <div ref={scrollRef} className="max-h-[46vh] overflow-y-auto px-4 py-3">
            {messages.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm text-[var(--ink2)]">Ask for dinner or lunch ideas for this week&apos;s open slots.</p>
                <button onClick={() => send(EXAMPLE)} className="mt-3 rounded-full border border-[var(--rule)] px-3 py-1.5 text-xs text-[var(--ink2)] hover:border-[var(--ink2)] hover:text-[var(--ink)]">
                  “{EXAMPLE}”
                </button>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {messages.map((m, mi) => (
                  <li key={mi} className={m.role === "user" ? "flex flex-col items-end" : "flex flex-col items-start"}>
                    <div
                      className={
                        m.role === "user"
                          ? "max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--ink)] px-3 py-2 text-sm text-[var(--paper)]"
                          : "max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-sm"
                      }
                    >
                      {m.content}
                    </div>
                    {m.suggestions && m.suggestions.length > 0 && (
                      <ul className="mt-2 flex w-full max-w-[95%] flex-col gap-1.5">
                        {m.suggestions.map((s) => {
                          const key = `${mi}:${s.id}`;
                          const state = added[key];
                          return (
                            <li key={key} className="flex items-stretch overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--card)]" style={state === "done" ? { borderColor: "var(--go)" } : undefined}>
                              <button
                                type="button"
                                onClick={() => setPreview({ key, meal: s })}
                                className="min-w-0 flex-1 px-2.5 py-1.5 text-left text-xs hover:bg-[var(--rule2)]"
                              >
                                <span className="block truncate font-medium underline decoration-[var(--rule)] underline-offset-2">{s.title}{s.isNew ? " (new)" : ""}</span>
                                <span className="text-[var(--ink2)]">{where(s)}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => add(key, s)}
                                disabled={!!state && state !== "err"}
                                className="shrink-0 border-l border-[var(--rule)] px-3 text-xs font-medium hover:bg-[var(--rule2)] disabled:opacity-70"
                                style={state === "done" ? { color: "var(--go)" } : undefined}
                              >
                                {state === "done" ? "✓ Added" : state === "adding" ? "…" : state === "err" ? "Retry" : "Add"}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                ))}
                {pending && (
                  <li className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-sm border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-sm text-[var(--ink2)]">Thinking…</div>
                  </li>
                )}
              </ul>
            )}
          </div>

          <div className="flex gap-2 border-t border-[var(--rule)] p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send(input)}
              placeholder="e.g. what can I do with ground turkey?"
              className="min-w-0 flex-1 rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-sm"
            />
            <button onClick={() => send(input)} disabled={pending || !input.trim()} className="shrink-0 rounded-lg bg-[var(--ink)] px-3 py-2 text-sm font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50">
              Send
            </button>
          </div>
        </div>
      )}

      {preview && (
        <RecipePreviewSheet
          source={
            preview.meal.recipeId
              ? { kind: "library", recipeId: preview.meal.recipeId, title: preview.meal.title }
              : { kind: "new", title: preview.meal.title, ingredients: preview.meal.ingredients ?? [], steps: preview.meal.steps ?? [], reheatsWell: preview.meal.reheatsWell }
          }
          multiplier={preview.meal.multiplier}
          context={`Suggested for ${where(preview.meal)}`}
          action={
            added[preview.key] === "done"
              ? { label: "Already added", run: () => {}, disabled: true }
              : { label: `Add to ${dayLabel(preview.meal.day as Day)} ${preview.meal.meal}`, run: () => add(preview.key, preview.meal) }
          }
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}
