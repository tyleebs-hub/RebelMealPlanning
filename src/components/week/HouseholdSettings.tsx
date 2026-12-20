"use client";

import { useState, useTransition } from "react";
import type { HouseholdConfig } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { setBudget, setHouseholdConfig } from "@/app/week/[start]/actions";


function Field({ label, hint, value, onChange }: { label: string; hint: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-[0.9375rem]">
        {label}
        <span className="ml-1.5 text-ink2">{hint}</span>
      </span>
      <input
        type="number"
        min={1}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="field !w-20 text-right tabular-nums"
      />
    </label>
  );
}

export function HouseholdSettings({ start, initial, budgets }: { start: string; initial: HouseholdConfig; budgets: { dinner: number; lunch: number } }) {
  const [cfg, setCfg] = useState(initial);
  const [money, setMoney] = useState(budgets);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  const dirty =
    cfg.dinnerServings !== initial.dinnerServings ||
    cfg.lunchServings !== initial.lunchServings ||
    cfg.targetDinners !== initial.targetDinners ||
    cfg.targetLunches !== initial.targetLunches ||
    money.dinner !== budgets.dinner ||
    money.lunch !== budgets.lunch;

  const save = () => {
    startTransition(async () => {
      await setHouseholdConfig(start, cfg);
      if (money.dinner !== budgets.dinner) await setBudget(start, "dinner", money.dinner);
      if (money.lunch !== budgets.lunch) await setBudget(start, "lunch", money.lunch);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  };

  return (
    <details className="card mt-10 px-5">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 font-medium">
        Servings, goals and budget
        <Icon name="down" size={18} className="text-ink2" />
      </summary>
      <div className="max-w-md border-t border-rule2 pb-5 pt-2">
        <Field label="Dinner" hint="servings a night" value={cfg.dinnerServings} onChange={(n) => setCfg({ ...cfg, dinnerServings: n })} />
        <Field label="Lunch" hint="servings each" value={cfg.lunchServings} onChange={(n) => setCfg({ ...cfg, lunchServings: n })} />
        <Field label="Dinners" hint="cooked a week" value={cfg.targetDinners} onChange={(n) => setCfg({ ...cfg, targetDinners: n })} />
        <Field label="Lunches" hint="packed a week" value={cfg.targetLunches} onChange={(n) => setCfg({ ...cfg, targetLunches: n })} />
        <Field label="Dinner budget" hint="dollars a week" value={money.dinner} onChange={(n) => setMoney({ ...money, dinner: n })} />
        <Field label="Lunch budget" hint="dollars a week" value={money.lunch} onChange={(n) => setMoney({ ...money, lunch: n })} />
        <button type="button" onClick={save} disabled={!dirty || pending} className="btn btn-primary mt-3">
          {pending ? "Saving…" : saved ? "Saved" : "Save"}
        </button>
      </div>
    </details>
  );
}
