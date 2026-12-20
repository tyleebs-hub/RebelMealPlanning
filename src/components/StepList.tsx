// A line like "MAKE THE MEAT FILLING." or "For the sauce:" is a section heading
// the source wrote among the steps: short, and all caps or ending in a colon.
const isHeading = (s: string) => {
  const t = s.trim();
  if (!t || t.length > 60) return false;
  // all caps needs a few words: a lone "BAKE." is a step someone shouted
  return t.endsWith(":") || (/[A-Z]/.test(t) && t === t.toUpperCase() && t.split(/\s+/).length >= 2);
};
const asHeading = (s: string) => {
  const t = s.trim().replace(/[:.]$/, "");
  return t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t;
};

// Numbered cooking steps, sized to read from across the counter. Section
// headings among them are shown as headings and don't take a number.
export function StepList({ steps }: { steps: string[] }) {
  const rows = steps.reduce<{ text: string; n: number | null }[]>((acc, s) => {
    const last = acc.reduce((m, r) => r.n ?? m, 0);
    acc.push(isHeading(s) ? { text: asHeading(s), n: null } : { text: s, n: last + 1 });
    return acc;
  }, []);
  return (
    <ol className="mt-3 space-y-5">
      {rows.map((r, i) =>
        r.n == null ? (
          <li key={i} className="label pt-2 first:pt-0">{r.text}</li>
        ) : (
          <li key={i} className="flex gap-3.5 leading-relaxed">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-go-soft text-[0.8125rem] font-semibold tabular-nums text-[var(--teal-text)]">
              {r.n}
            </span>
            <span className="min-w-0">{r.text}</span>
          </li>
        ),
      )}
    </ol>
  );
}
