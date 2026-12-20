"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});

  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <input
        type="password"
        name="password"
        autoFocus
        autoComplete="current-password"
        enterKeyHint="go"
        placeholder="Password"
        aria-label="Password"
        className="field !min-h-12"
      />
      {state.error && <p className="text-sm text-clay">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary !min-h-12 !text-base"
      >
        {pending ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
