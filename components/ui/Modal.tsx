"use client";

import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = "md",
  fitViewport = false,
  fillHeight = false,
  gutter = "default",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "mdWide" | "lg" | "xl" | "wide" | "batch" | "full";
  /** Never grow taller than the screen: the header and footer stay put and the
   *  body scrolls instead. Opt-in, because a scrolling body clips dropdowns that
   *  are not portaled (Combobox) — only use it where none sit in the body. */
  fitViewport?: boolean;
  /** Always as tall as the screen (implies fitViewport). The body is a flex
   *  column, so a child with `flex-1 min-h-0` — a data grid — takes whatever
   *  height the header and footer leave. Same Combobox caveat as fitViewport. */
  fillHeight?: boolean;
  /** Left/right padding of the header, body and footer: 14px by default,
   *  28px for "roomy" — for a form that wants more air at the edges. */
  gutter?: "default" | "roomy";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const px = gutter === "roomy" ? "px-xxl" : "px-lg";
  const fit = fitViewport || fillHeight;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/45 p-lg sm:p-xxl"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "bg-surface-lowest rounded-lg border border-hairline shadow-chrome w-full my-auto",
          // The overlay pads 14px (28px from sm) on each side; stay inside it.
          fit && "flex max-h-[calc(100dvh-28px)] flex-col sm:max-h-[calc(100dvh-56px)]",
          fillHeight && "h-[calc(100dvh-28px)] sm:h-[calc(100dvh-56px)]",
          // The data-entry batch modes: Multiple rows' former 1120px plus 10%.
          // Nearly the whole window — the overlay's padding keeps it off the
          // edges — for a wide data-entry grid (Batch Add / Batch Edit KPIs),
          // up to 1920px so their 14 columns fit on a large monitor.
          size === "full" && "max-w-[1920px]",
          size === "batch" && "max-w-[1232px]",
          // Between batch and full: a two-list editor (Manage Roster) that
          // wants room for its columns but should still read as a dialog.
          size === "wide" && "max-w-[1400px]",
          size === "xl" && "max-w-[1120px]",
          size === "lg" && "max-w-[860px]",
          size === "mdWide" && "max-w-[616px]",
          size === "md" && "max-w-[560px]",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={cn("flex shrink-0 items-start justify-between gap-md border-b border-hairline py-md", px)}>
          <div>
            <h2 className="text-heading-md text-on-surface">{title}</h2>
            {subtitle && <p className="text-caption-sm text-mute mt-tiny">{subtitle}</p>}
          </div>
          <button
            aria-label="Close"
            onClick={onClose}
            className="text-mute hover:text-on-surface rounded p-xs hover:bg-surface-soft transition-colors"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div
          className={cn(
            "py-md",
            px,
            fit && "min-h-0 overflow-y-auto",
            fillHeight && "flex flex-1 flex-col",
          )}
        >
          {children}
        </div>
        {footer && (
          <div
            className={cn(
              "flex shrink-0 items-center justify-end gap-sm border-t border-hairline py-md",
              px,
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
