"use client";

import type { UseFormRegisterReturn } from "react-hook-form";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
  icon?: React.ReactNode;
}

/**
 * Large radio "cards" (SPEC 8.5: big buttons, one-handed use).
 * Real radio inputs underneath, so keyboard and screen readers work as usual.
 */
export function OptionGroup({
  legend,
  options,
  registration,
  columns = 2,
  error,
}: {
  legend: string;
  options: Option[];
  registration: UseFormRegisterReturn;
  columns?: 1 | 2;
  error?: string;
}) {
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-invalid={error ? true : undefined}
    >
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div
        className={cn(
          "grid gap-2",
          columns === 2 ? "grid-cols-2" : "grid-cols-1",
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm [&_svg]:size-5 [&_svg]:shrink-0",
              "hover:bg-muted/60 has-checked:border-primary has-checked:bg-primary/10 has-checked:font-medium has-checked:text-primary",
              "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
            )}
          >
            <input
              type="radio"
              value={option.value}
              className="sr-only"
              {...registration}
            />
            {option.icon}
            {option.label}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
