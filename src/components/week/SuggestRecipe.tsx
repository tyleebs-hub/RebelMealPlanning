"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { suggestRecipe } from "@/app/week/[start]/actions";


export function SuggestRecipe({ start }: { start: string }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startT] = useTransition();
  const router = useRouter();

  const submit = () => {
    if (!url.trim()) return;
    setMsg(null);
    startT(async () => {
      const res = await suggestRecipe(start, url, note);
      if (res.ok) {
        setMsg({ ok: true, text: `Added "${res.title}". Tyler will see it on the plan.` });
        setUrl("");
        setNote("");
        router.refresh();
      } else {
        setMsg({ ok: false, text: `Couldn't read a recipe from that link. Text the link to Tyler instead. (${res.error.replace(/ You can still fill it in by hand\.$/, "")})` });
      }
    });
  };

  return (
    <section className="card mt-6 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Got an idea?</h2>
          <p className="mt-0.5 text-sm text-ink2">Paste a recipe link and Tyler will see it.</p>
        </div>
        {!open && (
          <button
            onClick={() => setOpen(true)}
            className="btn"
          >
            Suggest one
          </button>
        )}
      </div>

      {open && (
        <div className="mt-3 flex flex-col gap-2.5">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="Recipe link"
            aria-label="Recipe link"
            inputMode="url"
            autoFocus
            className="field"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="Note for Tyler (optional)"
            aria-label="Note for Tyler"
            className="field"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={submit}
              disabled={pending || !url.trim()}
              className="btn btn-primary"
            >
              {pending ? "Sending…" : "Send it over"}
            </button>
            <button
              onClick={() => { setOpen(false); setMsg(null); }}
              className="btn btn-quiet"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {msg && (
        <p
          className="mt-2.5 text-sm"
          style={{ color: msg.ok ? "var(--go)" : "var(--clay-bg)" }}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
