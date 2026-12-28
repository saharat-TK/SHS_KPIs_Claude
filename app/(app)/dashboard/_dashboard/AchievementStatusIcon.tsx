"use client";

import { Icon } from "@/components/ui/Icon";
import type { Health } from "@/lib/kpi/progress";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

/**
 * Status icon driven by the KPI's configured `health` thresholds — the exact
 * same signal shown in RingGauge, HeatmapTile, HeadlineStats, and
 * KpiDetailTable so tiles and tables never contradict each other.
 */
export function AchievementStatusIcon({
  health,
  pct,
  size = 20,
  className,
}: {
  health: Health | null;
  pct?: number | null;
  size?: number;
  className?: string;
}) {
  const t = useT();

  if (health === "healthy") {
    const label = t("dashboard.status.healthy");
    return (
      <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", className)}>
        <Icon name="check_circle" size={size} className="text-success [font-variation-settings:'FILL'_1]" />
      </span>
    );
  }
  if (health === "watch") {
    const label = t("dashboard.status.watch");
    return (
      <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", className)}>
        <Icon name="warning" size={size} className="text-warning [font-variation-settings:'FILL'_1]" />
      </span>
    );
  }
  if (health === "at_risk") {
    const label = t("dashboard.status.at_risk");
    return (
      <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", className)}>
        <Icon name="cancel" size={size} className="text-error [font-variation-settings:'FILL'_1]" />
      </span>
    );
  }
  if (pct != null) {
    const label = t("dashboard.status.ungraded");
    return (
      <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", className)}>
        <Icon name="radio_button_unchecked" size={size} className="text-stone" />
      </span>
    );
  }
  return null;
}
