// Numbered cooking steps, sized to read from across the counter.
export function StepList({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-3 space-y-5">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3.5 leading-relaxed">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-go-soft text-[0.8125rem] font-semibold tabular-nums text-[var(--teal-text)]">
            {i + 1}
          </span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}
