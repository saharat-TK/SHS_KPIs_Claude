"use client";

import { cn } from "@/lib/utils";
import { HEALTH_SURFACE } from "@/lib/kpi/progress";
import { Icon } from "./Icon";
import { Card } from "./Card";
import { CountUp } from "./CountUp";
import { kpiLabel } from "./kpiLabel";

// Fill + label/unit colour, kept paired: a tinted card needs its muted text
// darkened to stay legible (text-mute on any of these fills is only ~3.7:1,
// under AA for 12-13px, while each pairing below clears 6:1). The value itself
// stays text-on-surface — near-black is the most readable on all five fills.
//
// healthy/watch/at_risk come from HEALTH_SURFACE (lib/kpi/progress.ts) — the
// same Badge success/warning/error tones the Threshold sidebar card uses, kept
// in one place rather than duplicated per consumer. `soft` is StatCard's own
// paler derivative of healthy, for grouping cards that carry no status —
// deliberately lighter than every status tint so it is never mistaken for one.
const TONES = {
  default: { card: "", muted: "text-mute" },
  soft: { card: "!bg-[#f2f8ea] !border-[#cfe3b4]", muted: "text-[#2f6500]" },
  ...HEALTH_SURFACE,
  // Dashboard-only headline tones put semantic colour in the card surface.
  // Every foreground becomes light so the compact figures, labels, and deltas
  // remain legible against the darker fills.
  headline_neutral: { card: "!bg-inverse-surface !border-white/20", muted: "text-white/80" },
  headline_green: { card: "!bg-[#65a30d] !border-[#65a30d]", muted: "text-white/80" },
  headline_healthy: { card: "!bg-[#65a30d] !border-[#65a30d]", muted: "text-white/80" },
  headline_watch: { card: "!bg-[#ea580c] !border-[#ea580c]", muted: "text-white/80" },
  headline_at_risk: { card: "!bg-[#dc2626] !border-[#dc2626]", muted: "text-white/80" },
} as const;

const ACCENTS = {
  healthy: { border: "border-t-[3px] border-t-success", iconWrap: "bg-success/10 text-success" },
  watch: { border: "border-t-[3px] border-t-warning", iconWrap: "bg-warning/10 text-warning" },
  at_risk: { border: "border-t-[3px] border-t-error", iconWrap: "bg-error/10 text-error" },
  info: { border: "border-t-[3px] border-t-link-blue", iconWrap: "bg-link-blue/10 text-link-blue" },
  neutral: { border: "border-t-[3px] border-t-hairline", iconWrap: "bg-surface-container text-mute" },
} as const;

export function StatCard({
  label,
  value,
  unit,
  delta,
  icon,
  tone = "default",
  accent,
  footer,
  onClick,
  active = false,
  className,
  animate = false,
  digits = 0,
  emphasis = "default",
  title,
  visual,
}: {
  label: string;
  value: string | number;
  unit?: string;
  delta?: { value: string; direction: "up" | "down" | "flat" };
  icon?: string;
  /** Tints the card: "soft" to group status-free stats, or a Health value to
   *  show threshold status. Omit for the plain white card. */
  tone?: keyof typeof TONES;
  /** Clean-white modern analytics style: colored top accent bar + soft tinted
   *  icon pill instead of a full-card fill. */
  accent?: keyof typeof ACCENTS;
  /** Optional footer slot beneath the delta (e.g. a stacked progress bar). */
  footer?: React.ReactNode;
  /** Turns the card into an interactive trigger button. */
  onClick?: () => void;
  /** Visual highlight when the card's quick filter is active. */
  active?: boolean;
  className?: string;
  /** Count the value up from zero on mount and on every change. Numeric values
   *  only — a string value is always rendered as given. */
  animate?: boolean;
  /** Decimal places for the animated value. */
  digits?: number;
  /** "figure" is the dashboard headline hierarchy: tiny uppercase label, larger
   *  figure, unit demoted beside it. Everywhere else keeps the default — this
   *  card is used on four other pages that are not headlines. */
  emphasis?: "default" | "figure";
  /** Native tooltip, for naming a second reading of the same number (e.g. the
   *  graded-only percentage behind a met-of-total figure). */
  title?: string;
  /** A small graphic restating this card's own number — a ring, a sparkline.
   *  Sits to the right of the figure and takes the icon's place, so pass one or
   *  the other, not both. */
  visual?: React.ReactNode;
}) {
  const toneClasses = TONES[tone];
  const accentStyle = accent ? ACCENTS[accent] : null;
  const figure = emphasis === "figure";
  const inverse = tone.startsWith("headline_");
  const dirColor =
    inverse
      ? "text-white/85"
      : delta?.direction === "up"
        ? "text-success"
        : delta?.direction === "down"
          ? "text-error"
          : "text-mute";
  const dirIcon =
    delta?.direction === "up"
      ? "trending_up"
      : delta?.direction === "down"
        ? "trending_down"
        : "trending_flat";

  const body = (
    <>
      <div className="flex items-center justify-between gap-sm">
        <span
          className={cn(
            figure ? "text-utility-xs uppercase tracking-wide" : "text-label-md",
            toneClasses.muted,
          )}
        >
          {kpiLabel(label)}
        </span>
        {icon && !visual && (
          accentStyle ? (
            <span
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                accentStyle.iconWrap,
              )}
            >
              <Icon name={icon} size={18} />
            </span>
          ) : (
            <Icon name={icon} size={20} className={inverse ? "text-white" : "text-primary"} />
          )
        )}
      </div>
      <div className="flex items-end gap-xs">
        <span
          className={cn(
            inverse ? "text-white" : "text-on-surface",
            "leading-none tabular-nums",
            figure ? "text-display-lg" : "text-display-md",
          )}
        >
          {animate && typeof value === "number" ? (
            <CountUp value={value} digits={digits} />
          ) : (
            value
          )}
        </span>
        {unit && (
          <span className={cn("text-body-sm", figure ? "mb-xs" : "mb-tiny", toneClasses.muted)}>
            {unit}
          </span>
        )}
      </div>
      {delta && (
        <span className={cn("inline-flex items-center gap-xs text-caption-sm", dirColor)}>
          <Icon name={dirIcon} size={16} />
          {delta.value}
        </span>
      )}
      {footer}
    </>
  );

  const cardClasses = cn(
    visual ? "flex items-center gap-md" : "flex flex-col gap-sm",
    figure ? "p-md" : "p-lg",
    accentStyle && "rounded-xl border border-black/[0.07] bg-surface-lowest shadow-card",
    accentStyle?.border,
    toneClasses.card,
    active && "ring-2 ring-primary ring-offset-1",
    onClick &&
      "w-full cursor-pointer text-left transition-all hover:shadow-card-hover hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:hover:translate-y-0",
    className,
  );

  const content = visual ? (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-sm">{body}</div>
      {visual}
    </>
  ) : (
    body
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} className={cardClasses}>
        {content}
      </button>
    );
  }

  return (
    <Card title={title} className={cardClasses}>
      {content}
    </Card>
  );
}
