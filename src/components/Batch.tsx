"use client";

import { createContext, useContext, useState } from "react";

// The batch size a recipe is being read at. The ingredient list sets it and the
// steps follow, so the amounts written into each step change with it.
const BatchContext = createContext<{ mult: number; setMult: (n: number) => void } | null>(null);

const clamp = (n: number) => Math.max(1, Math.min(8, Math.round(n)));

// With `value` and `onChange` the size is kept by whoever renders the scope
// (the cooking screen remembers it per recipe).
export function BatchScope({
  initial = 1,
  value,
  onChange,
  children,
}: {
  initial?: number;
  value?: number;
  onChange?: (n: number) => void;
  children: React.ReactNode;
}) {
  const [own, setOwn] = useState(clamp(initial));
  const mult = value != null ? clamp(value) : own;
  const setMult = (n: number) => {
    setOwn(clamp(n));
    onChange?.(clamp(n));
  };
  return <BatchContext.Provider value={{ mult, setMult }}>{children}</BatchContext.Provider>;
}

// Inside a BatchScope this is the shared size; outside one, a size of its own.
export function useBatch(initial = 1) {
  const shared = useContext(BatchContext);
  const own = useState(clamp(initial));
  return shared ?? { mult: own[0], setMult: own[1] };
}

export function useInBatchScope() {
  return useContext(BatchContext) != null;
}
