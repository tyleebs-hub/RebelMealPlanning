"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dayLabel, type Day } from "@/lib/week";
import { planChat, addChatMeal } from "@/app/week/[start]/ai-actions";
import type { ChatMessage } from "@/lib/ai/client";
import type { ChatMeal } from "@/lib/ai/validate";
import { Icon } from "@/components/Icon";
import { RecipePreviewSheet } from "@/components/RecipePreviewSheet";

const EXAMPLE = "Petite sirloin & Birds Eye veggies are on sale. Turn that into a couple dinners/lunches?";

type DisplayMsg = { role: "user" | "assistant"; content: string; suggestions?: ChatMeal[] };

// The model sometimes answers with **bold** and "- " lists; show those as such
// instead of raw asterisks.
function RichText({ text }: { text: string }) {
  return text
    .replace(/^[-*] /gm, "• ")
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part));
}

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
          : { role: "assistant", content: res.error },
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

  const where = (s: ChatMeal) => `${dayLabel(s.day as Day)} ${s.meal}${s.multiplier > 1 ? `, ${s.multiplier}× batch` : ""}`;

  return (
    <section className="card mt-8 overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3.5 px-5 py-4 text-left hover:bg-rule2/50">
        <Icon name="chat" size={22} className="text-go" />
        <span className="min-w-0 flex-1">
          <span className="section-title block">Talk through meal ideas</span>
          <span className="mt-0.5 block text-sm text-ink2">Say what&apos;s on sale or in the fridge and get ideas for the open days.</span>
        </span>
        <Icon name="down" size={20} className={`text-ink2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-rule2">
          <div ref={scrollRef} className="max-h-[55vh] overflow-y-auto px-5 py-4">
            {messages.length === 0 ? (
              <button type="button" onClick={() => send(EXAMPLE)} className="w-full rounded-2xl border border-dashed border-rule px-4 py-3 text-left text-sm text-ink2 hover:border-ink2 hover:text-ink">
                Try: {EXAMPLE}
              </button>
            ) : (
              <ul className="flex flex-col gap-4">
                {messages.map((m, mi) => (
                  <li key={mi} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                    <div
                      className={
                        m.role === "user"
                          ? "max-w-[85%] rounded-2xl rounded-br-md bg-go px-4 py-2.5 text-[0.9375rem] text-paper"
                          : "max-w-full whitespace-pre-wrap text-[0.9375rem] leading-relaxed"
                      }
                    >
                      {m.role === "user" ? m.content : <RichText text={m.content} />}
                    </div>
                    {m.suggestions && m.suggestions.length > 0 && (
                      <ul className="mt-2.5 w-full divide-y divide-rule2 rounded-2xl border border-rule2 px-3.5">
                        {m.suggestions.map((s) => {
                          const key = `${mi}:${s.id}`;
                          const state = added[key];
                          return (
                            <li key={key} className="flex items-center gap-3 py-1">
                              <button type="button" onClick={() => setPreview({ key, meal: s })} className="min-w-0 flex-1 py-2 text-left hover:text-go">
                                <span className="block font-semibold leading-snug">{s.title}</span>
                                <span className="text-sm text-ink2">{where(s)}{s.isNew ? ", new recipe" : ""}</span>
                              </button>
                              {state === "done" ? (
                                <span className="flex items-center gap-1 text-sm font-medium text-go"><Icon name="check" size={17} /> Added</span>
                              ) : (
                                <button type="button" onClick={() => add(key, s)} disabled={state === "adding"} className="btn btn-sm">
                                  {state === "adding" ? "Adding…" : state === "err" ? "Try again" : "Add"}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                ))}
                {pending && <li className="text-sm text-ink2" aria-live="polite">Thinking…</li>}
              </ul>
            )}
          </div>

          <div className="flex gap-2 border-t border-rule2 p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send(input)}
              placeholder="What can I do with ground turkey?"
              aria-label="Ask for meal ideas"
              className="field"
            />
            <button type="button" onClick={() => send(input)} disabled={pending || !input.trim()} className="btn btn-primary">Send</button>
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
