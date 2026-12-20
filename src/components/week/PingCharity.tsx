"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { pingCharity } from "@/app/week/[start]/actions";

export function PingCharity() {
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const generate = () => {
    startTransition(async () => {
      const { message } = await pingCharity();
      setMsg(message);
      setCopied(false);
    });
  };

  const copy = async () => {
    if (!msg) return;
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-3">
      {!msg && (
        <button type="button" onClick={generate} disabled={pending} className="btn">
          <Icon name="chat" size={18} /> {pending ? "Writing it…" : "Write her a message"}
        </button>
      )}
      {msg && (
        <div className="card p-4">
          <p className="break-words text-[0.9375rem]">{msg}</p>
          <button type="button" onClick={copy} className="btn btn-primary btn-sm mt-3">{copied ? "Copied" : "Copy message"}</button>
        </div>
      )}
    </div>
  );
}
