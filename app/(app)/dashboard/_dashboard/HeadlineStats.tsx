"use client";

import { StatCard, RingGauge } from "@/components/ui";
import type { DashboardSummary, RecordingMix, TargetsMet } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";
import { formatNumber } from "@/lib/utils";
import { achievementBand, metBand } from "./metBand";

const RING_FILL = {
  healthy: "#3f8500",
  watch: "#d97706",
  at_risk: "#dc2626",
  neutral: "#cbd5e1",
} as const;

export type HeadlineQuickFilter = "at_risk" | "no_data";

/**
 * Four clean white headline cards with subtle semantic top accents and soft
 * tinted icon pills. Actionable cards (Recorded missing, At Risk) jump straight
 * to the filtered detail table on click.
 */
export function HeadlineStats({
  targets,
  summary,
  recording,
  onQuickFilter,
}: {
  targets: TargetsMet;
  summary: DashboardSummary;
  recording: RecordingMix;
  onQuickFilter?: (filter: HeadlineQuickFilter) => void;
}) {
  const t = useT();
  const ungradable = targets.total - targets.graded;
  const notRecorded = recording.carried + recording.missing;
  const metTone = metBand(targets.pctOfAll);
  const averageTone = achievementBand(summary.avgAchievement);

  const recordedPct = recording.total > 0 ? (recording.recorded / recording.total) * 100 : 0;
  const carriedPct = recording.total > 0 ? (recording.carried / recording.total) * 100 : 0;
  const missingPct = recording.total > 0 ? (recording.missing / recording.total) * 100 : 0;

  return (
    <div className="grid grid-cols-1 gap-md sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label={t("dashboard.stats.kpisMetTarget")}
        value={targets.met}
        unit={t("dashboard.stats.ofTotal", { total: targets.total })}
        emphasis="figure"
        animate
        accent={metTone ?? "neutral"}
        visual={
          <RingGauge
            value={targets.met}
            total={targets.total}
            fill={metTone ? RING_FILL[metTone] : RING_FILL.neutral}
            label={`${targets.met} / ${targets.total}`}
            contrast="default"
          />
        }
        title={
          targets.graded === 0
            ? t("dashboard.stats.metTooltipEmpty")
            : t("dashboard.stats.metTooltipGradable", {
                met: targets.met,
                graded: targets.graded,
                pct: formatNumber(summary.pctOnTarget ?? 0, 1),
              })
        }
        delta={{
          value:
            ungradable > 0
              ? t("dashboard.stats.notYetGradable", { count: ungradable })
              : t("dashboard.stats.allGradable", { total: targets.total }),
          direction: "flat",
        }}
        className="animate-fade-up"
      />
      <StatCard
        label={t("dashboard.stats.avgAchievement")}
        value={summary.avgAchievement ?? "—"}
        unit={summary.avgAchievement == null ? undefined : "%"}
        digits={1}
        icon="speed"
        emphasis="figure"
        animate
        accent={averageTone ?? "neutral"}
        delta={{
          value: t("dashboard.stats.kpisWithData", { count: summary.withData }),
          direction: "flat",
        }}
        className="animate-fade-up [animation-delay:60ms]"
      />
      <StatCard
        label={t("dashboard.stats.recordedThisQuarter")}
        value={recording.recorded}
        unit={t("dashboard.stats.ofTotal", { total: recording.total })}
        icon="edit_note"
        emphasis="figure"
        animate
        accent={recording.missing > 0 ? "info" : "healthy"}
        title={
          recording.missing > 0 && onQuickFilter
            ? `${t("dashboard.stats.recordedTooltip")} · ${t("dashboard.stats.clickToFilter")}`
            : t("dashboard.stats.recordedTooltip")
        }
        onClick={recording.missing > 0 && onQuickFilter ? () => onQuickFilter("no_data") : undefined}
        delta={{
          value:
            notRecorded === 0
              ? t("dashboard.stats.fullyUpToDate")
              : `${t("dashboard.stats.carriedCount", { count: recording.carried })} · ${t("dashboard.stats.missingCount", { count: recording.missing })}`,
          direction: recording.missing > 0 ? "down" : "flat",
        }}
        footer={
          recording.total > 0 ? (
            <div className="mt-tiny flex flex-col gap-xs">
              <div
                className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high"
                aria-hidden="true"
              >
                {recordedPct > 0 && (
                  <div className="h-full bg-success transition-all" style={{ width: `${recordedPct}%` }} />
                )}
                {carriedPct > 0 && (
                  <div className="h-full bg-link-blue transition-all" style={{ width: `${carriedPct}%` }} />
                )}
                {missingPct > 0 && (
                  <div className="h-full bg-surface-dim transition-all" style={{ width: `${missingPct}%` }} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-sm gap-y-tiny text-[11px] text-mute">
                <span className="inline-flex items-center gap-xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  {t("dashboard.stats.recordedShort", { count: recording.recorded })}
                </span>
                <span className="inline-flex items-center gap-xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-link-blue" />
                  {t("dashboard.stats.carriedCount", { count: recording.carried })}
                </span>
                <span className="inline-flex items-center gap-xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-stone/60" />
                  {t("dashboard.stats.missingCount", { count: recording.missing })}
                </span>
              </div>
            </div>
          ) : undefined
        }
        className="animate-fade-up [animation-delay:120ms]"
      />
      <StatCard
        label={t("dashboard.stats.atRisk")}
        value={summary.atRisk}
        icon="warning"
        emphasis="figure"
        animate
        accent={summary.atRisk > 0 ? "at_risk" : "neutral"}
        title={
          summary.atRisk > 0 && onQuickFilter ? t("dashboard.stats.clickToFilter") : undefined
        }
        onClick={summary.atRisk > 0 && onQuickFilter ? () => onQuickFilter("at_risk") : undefined}
        delta={{
          value:
            summary.watch > 0
              ? t("dashboard.stats.onWatchCount", { count: summary.watch })
              : t("dashboard.stats.noneOnWatch"),
          direction: summary.atRisk > 0 ? "down" : "flat",
        }}
        className="animate-fade-up [animation-delay:180ms]"
      />
    </div>
  );
}
