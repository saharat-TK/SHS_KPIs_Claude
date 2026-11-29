"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import { formatKpiTargetDisplay, sanitizeKpiTargetInput } from "@/lib/kpi/kpiBatch";
import { cn } from "@/lib/utils";

const INVALID = "border-error bg-error/10 focus:border-error focus:ring-error";

/** A Batch Add / Batch Edit target cell. It takes numbers only (digits and one
 *  decimal point; a pasted "1,250" keeps its digits) and, when not being
 *  edited, shows thousands with commas. The row holds the plain number. */
export function TargetInput({
  label,
  value,
  issue,
  onChange,
}: {
  label: string;
  value: string;
  /** The rule this cell breaks, if any: outlined in red, with it as the tooltip. */
  issue?: string;
  onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Input
      aria-label={label}
      aria-invalid={issue ? true : undefined}
      title={issue}
      inputMode="decimal"
      autoComplete="off"
      className={cn("w-[7rem] min-w-[7rem] px-sm text-right", issue && INVALID)}
      value={focused ? value : formatKpiTargetDisplay(value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => onChange(sanitizeKpiTargetInput(e.target.value))}
    />
  );
}
