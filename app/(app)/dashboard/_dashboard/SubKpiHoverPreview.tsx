"use client";

import type { ReactNode } from "react";
import { HoverInfoCard } from "@/components/ui";
import { AchievementBar } from "./AchievementBar";
import type { KpiStatus } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";
import { formatNumber } from "@/lib/utils";

const metric = (value: number | null, unit: string | null) =>
  value == null ? "—" : `${formatNumber(value, 2)}${unit ? ` ${unit}` : ""}`;

/**
 * A dashboard-local preview showing a sub-KPI's performance numbers, built on
 * the shared `HoverInfoCard` shell (portals to document.body, keeping dense-grid
 * details visible even when the grid itself scrolls inside a fixed-height card).
 */
export function SubKpiHoverPreview({
  status,
  children,
}: {
  status: KpiStatus;
  children: ReactNode;
}) {
  const t = useT();
  const statusLabel = () => {
    if (status.health === "healthy") return t("dashboard.status.healthy");
    if (status.health === "watch") return t("dashboard.status.watch");
    if (status.health === "at_risk") return t("dashboard.status.at_risk");
    return status.value == null ? t("dashboard.status.no_data") : t("dashboard.status.ungraded");
  };

  return (
    <HoverInfoCard
      wrapperClassName="block h-full"
      panel={
        <>
          <p className="text-body-sm font-bold leading-snug">{status.name}</p>
          <div className="mt-sm grid grid-cols-2 gap-x-md gap-y-xs text-caption-sm">
            <span className="text-white/70">{t("dashboard.breakdown.actualShort")}</span>
            <span className="text-right tabular-nums">{metric(status.value, status.unit)}</span>
            <span className="text-white/70">{t("dashboard.breakdown.targetShort")}</span>
            <span className="text-right tabular-nums">{metric(status.quarterTarget, status.unit)}</span>
            <span className="text-white/70">{t("dashboard.breakdown.statusLabel")}</span>
            <span className="text-right font-medium">{statusLabel()}</span>
          </div>
          <div className="mt-md flex items-baseline justify-between gap-sm text-caption-sm">
            <span className="text-white/70">{t("dashboard.breakdown.achievementLabel")}</span>
            <span className="text-body-sm font-bold tabular-nums">
              {status.pct == null ? "—" : `${formatNumber(status.pct, 0)}%`}
            </span>
          </div>
          <AchievementBar
            pct={status.pct}
            health={status.health}
            size="sm"
            showValue={false}
            className="mt-xs w-full"
          />
        </>
      }
    >
      {children}
    </HoverInfoCard>
  );
}
