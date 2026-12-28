import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

const base =
  "w-full h-[36px] px-md bg-surface-lowest rounded border border-hairline focus:border-primary-container focus:ring-1 focus:ring-primary-container outline-none text-body-sm text-on-surface placeholder:text-stone transition-colors disabled:bg-surface-soft disabled:text-mute";

export const Input = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...rest }, ref) => (
  <input ref={ref} className={cn(base, className)} {...rest} />
));
Input.displayName = "Input";

export const SearchInput = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...rest }, ref) => (
  <div className="relative w-full">
    <Icon
      name="search"
      size={20}
      className="absolute left-md top-1/2 -translate-y-1/2 text-mute pointer-events-none"
    />
    <input ref={ref} className={cn(base, "h-[34px] pl-[36px]", className)} {...rest} />
  </div>
));
SearchInput.displayName = "SearchInput";

const selectChevronBg =
  "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%235e5e5e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")] bg-no-repeat bg-[right_10px_center] bg-[length:16px_16px]";

export const Select = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...rest }, ref) => (
  <select
    ref={ref}
    className={cn(base, "pr-8 appearance-none cursor-pointer", selectChevronBg, className)}
    {...rest}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-xs">
      <span className="text-label-md text-on-surface">{label}</span>
      {children}
      {hint && <span className="text-caption-sm text-mute">{hint}</span>}
    </label>
  );
}
