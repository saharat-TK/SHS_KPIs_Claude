"use client";

import { Button, Card, CountUp, RingGauge, HEALTH_FILL } from "@/components/ui";
import type { CategoryDetailRow } from "@/lib/kpi/dashboard";
import { kpiLabel } from "@/components/ui/kpiLabel";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { KpiMiniBars } from "./KpiMiniBars";
import { metBand } from "./metBand";

const CATEGORY_DONUT_FILL = {
  healthy: "#3f8500",
  watch: "#d97706",
  at_risk: "#dc2626",
} as const;

const CATEGORY_KPI_NAME_ORDER = new Intl.Collator("en", {
  sensitivity: "base",
  numeric: true,
});

function ScorecardTile({
  row,
  onSelect,
  onOpenKpi,
}: {
  row: CategoryDetailRow;
  onSelect: () => void;
  onOpenKpi: (kpiId: number) => void;
}) {
  const t = useT();
  const band = metBand(row.pctMet);
  const donutFill = band ? CATEGORY_DONUT_FILL[band] : HEALTH_FILL.no_data;

  return (
    <Card className="flex flex-col gap-md rounded-xl border border-black/[0.07] p-md shadow-card">
      <div className="flex items-center justify-between gap-md">
        <h3 className="text-heading-md text-on-surface">{row.label}</h3>
        <Button
          variant="ghost"
          size="sm"
          iconRight="chevron_right"
          onClick={onSelect}
          aria-label={`${t("dashboard.breakdown.viewGroup")} ${row.label}`}
          className="shrink-0"
        >
          {t("dashboard.breakdown.viewGroup")}
        </Button>
      </div>

      <div className="flex flex-col gap-md lg:flex-row lg:items-start">
        <div className="flex flex-col gap-md lg:w-[180px] lg:shrink-0 lg:items-center">
          <div className="flex items-center gap-md lg:flex-col lg:items-center">
            <RingGauge
              value={row.onTarget}
              total={row.total}
              size={108}
              stroke={9}
              fill={donutFill}
              label={`${row.onTarget} / ${row.total}`}
              centerTextClassName="text-[28px] leading-none"
              animateCenterValue
            />
            <div className="lg:text-center">
              <p className="text-utility-xs uppercase text-mute">
                {kpiLabel(t("dashboard.breakdown.kpisMetLabel"))}
              </p>
              <p className="mt-tiny text-caption-sm text-mute tabular-nums">
                <CountUp value={row.onTarget} /> / <CountUp value={row.total} />
              </p>
            </div>
          </div>

          <div aria-hidden="true" className="hidden h-px w-16 shrink-0 bg-black/10 lg:block" />

          <div className="lg:text-center">
            <span className="text-[32px] font-bold leading-none text-on-surface tabular-nums">
              {row.pct == null ? "—" : <CountUp value={row.pct} suffix="%" />}
            </span>
            <p className="mt-xs text-utility-xs uppercase text-mute">
              {t("dashboard.breakdown.avgAchievementLabel")}
            </p>
            <p className="mt-tiny text-caption-sm text-mute">
              {t("dashboard.breakdown.kpiCount", { count: row.total })}
            </p>
          </div>
        </div>

        <div className="min-w-0 flex-1 border-t border-black/[0.07] pt-md lg:border-l lg:border-t-0 lg:pl-md lg:pt-0">
          <KpiMiniBars
            statuses={[...row.statuses].sort((a, b) => CATEGORY_KPI_NAME_ORDER.compare(a.name, b.name))}
            onOpenKpi={onOpenKpi}
            layout="row"
          />
        </div>
      </div>
    </Card>
  );
}

export function StrategyScorecards({
  rows,
  onSelect,
  onOpenKpi,
}: {
  rows: CategoryDetailRow[];
  onSelect: (groupId: string) => void;
  onOpenKpi: (kpiId: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-md">
      {rows.map((row, i) => (
        <div
          key={row.id}
          className={cn("animate-fade-up")}
          style={{ animationDelay: `${Math.min(i, 5) * 40}ms` }}
        >
          <ScorecardTile
            row={row}
            onSelect={() => onSelect(row.id)}
            onOpenKpi={onOpenKpi}
          />
        </div>
      ))}
    </div>
  );
}
