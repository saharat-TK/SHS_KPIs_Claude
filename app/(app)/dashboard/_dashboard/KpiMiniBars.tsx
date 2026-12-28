"use client";

import { CountUp } from "@/components/ui";
import type { KpiStatus } from "@/lib/kpi/dashboard";
import type { Health } from "@/lib/kpi/progress";
import { useT } from "@/lib/i18n/useT";
import { cn, formatNumber } from "@/lib/utils";
import { AchievementBar } from "./AchievementBar";
import { AchievementStatusIcon } from "./AchievementStatusIcon";
import { SubKpiHoverPreview } from "./SubKpiHoverPreview";
import { subKpiDensity } from "./subKpiDensity";

const HEATMAP_SURFACE: Record<Health, string> = {
  healthy: "border-success/30 bg-success/15 text-[#284400] hover:bg-success/25",
  watch: "border-warning/35 bg-warning/15 text-[#7c3700] hover:bg-warning/25",
  at_risk: "border-error/30 bg-error/15 text-[#93000a] hover:bg-error/25",
};

const fmt = (n: number | null) => (n == null ? "—" : formatNumber(n, 2));

const TILE_BASE =
  "rounded-xl border border-black/[0.07] bg-surface-soft/70 text-left transition-all hover:border-primary/40 hover:bg-surface-lowest hover:shadow-card hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 motion-reduce:hover:translate-y-0";

function FullTile({
  status,
  index,
  row,
  onOpenKpi,
}: {
  status: KpiStatus;
  index: number;
  row: boolean;
  onOpenKpi: (kpiId: number) => void;
}) {
  const t = useT();
  const actualLabel = t("dashboard.breakdown.actualShort");
  const targetLabel = t("dashboard.breakdown.targetShort");

  return (
    <button
      type="button"
      onClick={() => onOpenKpi(status.kpiId)}
      title={status.name}
      className={cn(
        TILE_BASE,
        "flex h-full flex-col gap-xs p-md animate-fade-up",
        row && "min-h-[212px] w-[calc(50%-0.25rem)] sm:w-[178px]",
      )}
      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
    >
      <span className="text-utility-xs uppercase text-mute">K{index + 1}</span>
      <span
        className={cn(
          row
            ? "line-clamp-4 min-h-[5em] text-[14.5px] leading-snug"
            : "line-clamp-2 text-caption-sm",
          "font-medium text-on-surface",
        )}
      >
        {status.name}
      </span>
      {row ? (
        <>
          <div
            className="mt-auto flex flex-col gap-tiny pt-xs text-caption-sm tabular-nums text-mute"
            title={`${fmt(status.value)} / ${fmt(status.quarterTarget)}${status.unit ? ` ${status.unit}` : ""}`}
          >
            <span className="truncate">
              <span className="font-semibold text-on-surface/80">{actualLabel}</span>{" "}
              {status.value == null ? "—" : <CountUp value={status.value} digits={2} />}
              {status.unit ? ` ${status.unit}` : ""}
            </span>
            <span className="truncate">
              <span className="font-semibold text-on-surface/80">{targetLabel}</span>{" "}
              {status.quarterTarget == null ? "—" : <CountUp value={status.quarterTarget} digits={2} />}
              {status.unit ? ` ${status.unit}` : ""}
            </span>
          </div>
          <div className="flex items-center justify-end gap-xs pt-tiny">
            <AchievementStatusIcon health={status.health} pct={status.pct} size={22} />
            <span className="text-[26px] font-bold leading-none tabular-nums text-on-surface">
              {status.pct == null ? "—" : <CountUp value={status.pct} suffix="%" />}
            </span>
          </div>
        </>
      ) : (
        <div className="mt-auto flex flex-col gap-tiny pt-xs">
          <AchievementBar pct={status.pct} health={status.health} size="sm" />
          {(status.value != null || status.quarterTarget != null) && (
            <span
              className="truncate text-utility-xs font-normal tabular-nums text-mute"
              title={`${fmt(status.value)} / ${fmt(status.quarterTarget)}${status.unit ? ` ${status.unit}` : ""}`}
            >
              {fmt(status.value)} / {fmt(status.quarterTarget)}
              {status.unit ? ` ${status.unit}` : ""}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

function CompactDetailTile({
  status,
  index,
  onOpenKpi,
}: {
  status: KpiStatus;
  index: number;
  onOpenKpi: (kpiId: number) => void;
}) {
  const t = useT();
  return (
    <SubKpiHoverPreview status={status}>
      <button
        type="button"
        onClick={() => onOpenKpi(status.kpiId)}
        title={status.name}
        className={cn(TILE_BASE, "flex h-full w-full min-w-0 flex-col gap-tiny p-sm animate-fade-up")}
        style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      >
        <span className="text-utility-xs uppercase text-mute">K{index + 1}</span>
        <span className="line-clamp-2 text-[14px] font-medium leading-snug text-on-surface">
          {status.name}
        </span>
        <div className="mt-auto flex flex-wrap items-center justify-end gap-xs">
          <span className="text-[11px] font-normal text-mute">
            {t("dashboard.breakdown.achievedBy")}
          </span>
          <AchievementStatusIcon health={status.health} pct={status.pct} size={18} />
          <span className="text-[20px] font-bold leading-none tabular-nums text-on-surface">
            {status.pct == null ? "—" : <CountUp value={status.pct} suffix="%" />}
          </span>
        </div>
      </button>
    </SubKpiHoverPreview>
  );
}

function CompactTile({
  status,
  index,
  onOpenKpi,
}: {
  status: KpiStatus;
  index: number;
  onOpenKpi: (kpiId: number) => void;
}) {
  return (
    <SubKpiHoverPreview status={status}>
      <button
        type="button"
        onClick={() => onOpenKpi(status.kpiId)}
        className={cn(TILE_BASE, "flex h-full w-full min-w-0 flex-col gap-tiny p-sm animate-fade-up")}
        style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      >
        <span className="line-clamp-3 text-[13.5px] font-medium leading-snug text-on-surface">
          {status.name}
        </span>
        <div className="mt-auto flex items-center justify-end gap-tiny">
          <AchievementStatusIcon health={status.health} pct={status.pct} size={18} />
          <span className="text-[20px] font-bold leading-none tabular-nums text-on-surface">
            {status.pct == null ? "—" : <CountUp value={status.pct} suffix="%" />}
          </span>
        </div>
      </button>
    </SubKpiHoverPreview>
  );
}

function HeatmapTile({
  status,
  index,
  onOpenKpi,
}: {
  status: KpiStatus;
  index: number;
  onOpenKpi: (kpiId: number) => void;
}) {
  const surface = status.health
    ? HEATMAP_SURFACE[status.health]
    : "border-black/10 bg-surface-container text-mute hover:bg-surface-container-high";
  return (
    <SubKpiHoverPreview status={status}>
      <button
        type="button"
        onClick={() => onOpenKpi(status.kpiId)}
        aria-label={`K${index + 1}: ${status.name}`}
        className={cn(
          "aspect-square min-w-0 animate-fade-up rounded-lg border text-utility-xs font-bold transition-all hover:shadow-card hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 motion-reduce:hover:translate-y-0",
          surface,
        )}
        style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      >
        K{index + 1}
      </button>
    </SubKpiHoverPreview>
  );
}

export function KpiMiniBars({
  statuses,
  onOpenKpi,
  layout = "grid",
}: {
  statuses: KpiStatus[];
  onOpenKpi: (kpiId: number) => void;
  layout?: "grid" | "row";
}) {
  const row = layout === "row";
  const density = row ? subKpiDensity(statuses.length) : "full";
  const layoutClass = !row
    ? "grid grid-cols-2 gap-sm md:grid-cols-3 xl:grid-cols-4"
    : density === "full"
      ? "flex flex-wrap items-stretch gap-sm"
      : density === "compact_detail"
        ? "grid grid-cols-2 gap-sm sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 lg:auto-rows-[122px]"
        : density === "compact"
          ? "grid grid-cols-2 gap-xs sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 lg:auto-rows-[116px]"
          : "grid grid-cols-5 gap-xs pr-tiny sm:grid-cols-8 lg:grid-cols-10 lg:max-h-[214px] lg:overflow-y-auto lg:scroll-thin";

  return (
    <div className={layoutClass}>
      {statuses.map((status, index) => {
        if (density === "compact_detail") {
          return <CompactDetailTile key={status.kpiId} status={status} index={index} onOpenKpi={onOpenKpi} />;
        }
        if (density === "compact") {
          return <CompactTile key={status.kpiId} status={status} index={index} onOpenKpi={onOpenKpi} />;
        }
        if (density === "heatmap") {
          return <HeatmapTile key={status.kpiId} status={status} index={index} onOpenKpi={onOpenKpi} />;
        }
        return <FullTile key={status.kpiId} status={status} index={index} row={row} onOpenKpi={onOpenKpi} />;
      })}
    </div>
  );
}
