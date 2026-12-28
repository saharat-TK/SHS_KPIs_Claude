"use client";

import { Field, Select, SegmentedControl, type SegmentItem } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { PERFORMANCE_YEAR_COUNT, yearForYearNo } from "@/lib/kpi/performancePeriods";
import type { DashboardGroupBy } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";

/** The KPI type toggle plus the Year/Quarter controls the record page also uses.
 *  Everything below them on the dashboard reads from these three. */
export function DashboardFilterBar({
  year,
  quarter,
  startYear,
  openQuarters,
  kpiType,
  kpiTypeItems,
  groupBy,
  hideYearSelect = false,
  onChange,
  onTypeChange,
  onGroupByChange,
}: {
  year: number;
  quarter: number;
  /** Renders the Buddhist-era calendar year beside each year number. Omitted
   *  while the record is still loading. */
  startYear?: number;
  openQuarters: number[];
  kpiType: string;
  /** Built by the caller from the live kpi_type table, with per-type counts and
   *  the empty ones already marked disabled. */
  kpiTypeItems: SegmentItem[];
  groupBy: DashboardGroupBy;
  /** Hides the Year 1–5 dropdown (used by Data Table "All Strategic Sets" mode). */
  hideYearSelect?: boolean;
  onChange: (patch: { year?: number; quarter?: number }) => void;
  onTypeChange: (typeId: string) => void;
  onGroupByChange: (groupBy: DashboardGroupBy) => void;
}) {
  const t = useT();
  const groupByItems: SegmentItem[] = [
    { id: "category", label: t("dashboard.filters.shs") },
    { id: "edpex", label: t("dashboard.filters.edpex") },
  ];

  return (
    <div className="flex flex-col gap-sm rounded-xl border border-black/[0.07] bg-surface-lowest/95 px-md py-sm shadow-card backdrop-blur md:sticky md:top-[56px] md:z-20 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-wrap items-end gap-md">
        {/* Not a <Field>: that renders a <label>, and a label wrapping a button
            group makes its text activate the first button. The control carries
            its own aria-label instead. */}
        <div className="flex max-w-full flex-col gap-xs overflow-x-auto scroll-thin">
          <span className="text-caption-sm font-medium text-mute">{t("dashboard.filters.kpiType")}</span>
          <SegmentedControl
            items={kpiTypeItems}
            active={kpiType}
            onChange={onTypeChange}
            ariaLabel={t("dashboard.filters.kpiType")}
            selectionStyle="sliding"
            className="h-[36px] min-w-max"
          />
        </div>
        <div className="flex flex-col gap-xs">
          <span className="text-caption-sm font-medium text-mute">{t("dashboard.filters.groupBy")}</span>
          <SegmentedControl
            items={groupByItems}
            active={groupBy}
            onChange={(id) => onGroupByChange(id as DashboardGroupBy)}
            ariaLabel={t("dashboard.filters.groupBy")}
            selectionStyle="sliding"
            className="h-[36px]"
          />
        </div>

        <div aria-hidden="true" className="hidden self-stretch border-l border-hairline lg:block" />

        <div className="grid w-full grid-cols-1 gap-sm sm:flex sm:w-auto sm:flex-wrap sm:items-end sm:gap-md">
          {!hideYearSelect && (
            <Field label={t("dashboard.filters.year")}>
              <Select
                value={String(year)}
                onChange={(e) => onChange({ year: Number(e.target.value) })}
                className="h-[36px] w-full sm:w-auto sm:min-w-[180px] rounded-lg"
              >
                {Array.from({ length: PERFORMANCE_YEAR_COUNT }, (_, i) => i + 1).map((y) => (
                  <option key={y} value={y}>
                    {startYear
                      ? t("dashboard.filters.yearOptionWithBe", { n: y, be: yearForYearNo(startYear, y) })
                      : t("dashboard.filters.yearOption", { n: y })}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t("dashboard.filters.quarter")}>
            <Select
              value={String(quarter)}
              onChange={(e) => onChange({ quarter: Number(e.target.value) })}
              className="h-[36px] w-full sm:w-auto sm:min-w-[155px] rounded-lg"
            >
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  {t("dashboard.filters.quarterOption", { q })}
                  {openQuarters.includes(q) ? t("dashboard.filters.quarterOpenSuffix") : ""}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <p className="flex items-center gap-xs text-caption-sm text-mute lg:pb-xs">
        <Icon name="history" size={16} className="shrink-0 text-stone" />
        <span>{t("dashboard.filters.asOfHint", { q: quarter })}</span>
      </p>
    </div>
  );
}
