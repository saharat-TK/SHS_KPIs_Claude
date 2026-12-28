"use client";

import { Fragment, useMemo, useState } from "react";
import { Badge, Button, EmptyState, SearchInput, Select, Table, Td, Th, Tr } from "@/components/ui";
import { HEALTH_TONE } from "@/lib/kpi/progress";
import { UNCATEGORISED, type DashboardCategory, type KpiStatus } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";
import { cn, formatNumber } from "@/lib/utils";
import { AchievementBar } from "./AchievementBar";

export type DetailStatusFilter = "all" | "at_risk" | "watch" | "healthy" | "no_data";
type SortMode = "name" | "pct_asc" | "pct_desc" | "status";

const KPI_NAME_ORDER = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const STATUS_PRIORITY = (s: KpiStatus) => {
  if (s.health === "at_risk") return 0;
  if (s.value == null) return 1;
  if (s.health === "watch") return 2;
  if (s.health == null) return 3;
  return 4;
};

export function KpiDetailTable({
  statuses,
  groups,
  quarter,
  onOpenKpi,
  statusFilter: controlledFilter,
  onStatusFilterChange,
}: {
  statuses: KpiStatus[];
  groups: DashboardCategory[];
  quarter: number;
  onOpenKpi: (kpiId: number) => void;
  statusFilter?: DetailStatusFilter;
  onStatusFilterChange?: (filter: DetailStatusFilter) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [internalFilter, setInternalFilter] = useState<DetailStatusFilter>("all");
  const [sort, setSort] = useState<SortMode>("name");

  const statusFilter = controlledFilter ?? internalFilter;
  const setStatusFilter = onStatusFilterChange ?? setInternalFilter;

  const counts = useMemo(
    () => ({
      all: statuses.length,
      at_risk: statuses.filter((s) => s.health === "at_risk").length,
      watch: statuses.filter((s) => s.health === "watch").length,
      healthy: statuses.filter((s) => s.health === "healthy").length,
      no_data: statuses.filter((s) => s.value == null).length,
    }),
    [statuses],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return statuses.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q)) return false;
      if (statusFilter === "at_risk") return s.health === "at_risk";
      if (statusFilter === "watch") return s.health === "watch";
      if (statusFilter === "healthy") return s.health === "healthy";
      if (statusFilter === "no_data") return s.value == null;
      return true;
    });
  }, [statuses, query, statusFilter]);

  const sortRows = useMemo(() => {
    return (rows: KpiStatus[]) => {
      const copy = [...rows];
      if (sort === "pct_asc") {
        return copy.sort(
          (a, b) => (a.pct ?? Infinity) - (b.pct ?? Infinity) || KPI_NAME_ORDER.compare(a.name, b.name),
        );
      }
      if (sort === "pct_desc") {
        return copy.sort(
          (a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity) || KPI_NAME_ORDER.compare(a.name, b.name),
        );
      }
      if (sort === "status") {
        return copy.sort(
          (a, b) => STATUS_PRIORITY(a) - STATUS_PRIORITY(b) || (a.pct ?? Infinity) - (b.pct ?? Infinity),
        );
      }
      return copy.sort((a, b) => KPI_NAME_ORDER.compare(a.name, b.name));
    };
  }, [sort]);

  if (statuses.length === 0) {
    return (
      <EmptyState
        title={t("dashboard.breakdown.noKpisInGroupTitle")}
        message={t("dashboard.breakdown.noKpisInGroupMessage")}
      />
    );
  }

  const sections = groups
    .map((g) => ({
      group: g,
      rows: sortRows(filtered.filter((s) => (s.categoryId ?? UNCATEGORISED) === g.id)),
    }))
    .filter((s) => s.rows.length > 0);

  const sectioned = sort === "name" && sections.length > 1;
  const flatRows = sectioned ? [] : sortRows(filtered);

  const filterPills: { id: DetailStatusFilter; label: string; count: number }[] = [
    { id: "all", label: t("dashboard.breakdown.filterAll"), count: counts.all },
    { id: "at_risk", label: t("dashboard.breakdown.filterAtRisk"), count: counts.at_risk },
    { id: "watch", label: t("dashboard.breakdown.filterWatch"), count: counts.watch },
    { id: "healthy", label: t("dashboard.breakdown.filterHealthy"), count: counts.healthy },
    { id: "no_data", label: t("dashboard.breakdown.filterNoData"), count: counts.no_data },
  ];

  const row = (s: KpiStatus) => (
    <Tr key={s.kpiId} onClick={() => onOpenKpi(s.kpiId)}>
      <Td className="font-medium">{s.name}</Td>
      <Td align="right" className="tabular-nums whitespace-nowrap">
        {s.annualTarget == null ? "—" : `${formatNumber(s.annualTarget, 2)} ${s.unit ?? ""}`}
      </Td>
      <Td align="right" className="tabular-nums whitespace-nowrap">
        {s.quarterTarget == null ? "—" : `${formatNumber(s.quarterTarget, 2)} ${s.unit ?? ""}`}
      </Td>
      <Td align="right" className="font-medium tabular-nums whitespace-nowrap">
        {s.value == null ? "—" : `${formatNumber(s.value, 2)} ${s.unit ?? ""}`}
      </Td>
      <Td>
        <AchievementBar pct={s.pct} health={s.health} />
      </Td>
      <Td align="center" className="whitespace-nowrap">
        {s.health ? (
          <Badge tone={HEALTH_TONE[s.health]}>{t(`dashboard.status.${s.health}`)}</Badge>
        ) : (
          <span className="text-caption-sm text-mute">
            {s.value == null ? t("dashboard.status.no_data") : t("dashboard.status.ungraded")}
          </span>
        )}
      </Td>
    </Tr>
  );

  return (
    <div>
      <div className="flex flex-col gap-sm border-b border-black/[0.06] px-lg py-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-xs">
          {filterPills.map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(pill.id)}
                className={cn(
                  "inline-flex items-center gap-xs rounded-full border px-sm py-tiny text-caption-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-black/10 bg-surface-soft text-mute hover:border-black/20 hover:text-on-surface",
                )}
              >
                <span>{pill.label}</span>
                <span
                  className={cn(
                    "rounded-full px-xs text-[11px] tabular-nums",
                    active ? "bg-white/20 text-white" : "bg-surface-lowest text-mute",
                  )}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-xs sm:flex-row sm:items-center">
          <div className="w-full sm:w-[220px]">
            <SearchInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("dashboard.breakdown.searchPlaceholder")}
              aria-label={t("dashboard.breakdown.searchPlaceholder")}
              className="rounded-lg"
            />
          </div>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            aria-label={t("dashboard.breakdown.sortLabel")}
            className="h-[34px] w-full rounded-lg sm:w-[200px]"
          >
            <option value="name">{t("dashboard.breakdown.sortName")}</option>
            <option value="pct_asc">{t("dashboard.breakdown.sortPctAsc")}</option>
            <option value="pct_desc">{t("dashboard.breakdown.sortPctDesc")}</option>
            <option value="status">{t("dashboard.breakdown.sortStatus")}</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="filter_alt_off"
          title={t("dashboard.breakdown.noMatchesTitle")}
          message={t("dashboard.breakdown.noMatchesMessage")}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
              }}
            >
              {t("dashboard.breakdown.clearFilters")}
            </Button>
          }
        />
      ) : (
        <Table className="min-w-[680px]">
          <thead>
            <tr>
              <Th>{t("dashboard.breakdown.colKpi")}</Th>
              <Th align="right">{t("dashboard.breakdown.colAnnualTarget")}</Th>
              <Th align="right">{t("dashboard.breakdown.colQuarterTarget", { q: quarter })}</Th>
              <Th align="right">{t("dashboard.breakdown.colValue")}</Th>
              <Th>{t("dashboard.breakdown.colAchievement")}</Th>
              <Th align="center">{t("dashboard.breakdown.colStatus")}</Th>
            </tr>
          </thead>
          <tbody>
            {sectioned
              ? sections.map(({ group, rows }) => (
                  <Fragment key={group.id}>
                    <tr>
                      <td
                        colSpan={6}
                        className="border-b border-hairline bg-surface-soft px-lg py-xs text-label-md font-bold text-on-surface"
                      >
                        {group.label}
                        <span className="ml-xs font-normal text-mute">
                          · {t("dashboard.breakdown.kpiCount", { count: rows.length })}
                        </span>
                      </td>
                    </tr>
                    {rows.map(row)}
                  </Fragment>
                ))
              : flatRows.map(row)}
          </tbody>
        </Table>
      )}
    </div>
  );
}
