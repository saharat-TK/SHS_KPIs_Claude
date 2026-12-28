"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  HoverInfoCard,
  Icon,
  PageHeader,
  QueryBoundary,
  Select,
  Tabs,
} from "@/components/ui";
import {
  useContinuousDataTable,
  useEdpexCatalog,
  useKpiTypes,
  usePerfMetricsByRecord,
} from "@/lib/data/hooks";
import { downloadCsv } from "@/lib/csv";
import { ALL_KPI_TYPES } from "@/lib/kpi/dashboard";
import { HEALTH_TONE } from "@/lib/kpi/progress";
import {
  DATA_TABLE_YEARS,
  allExpandableKeys,
  areaKey,
  buildDataTable,
  buildDataTableCsv,
  groupKey,
  indicatorKey,
  kpiKey,
  metricsByKpi,
  type DataTableKpi,
  type DataTableRow,
  type GroupYearCell,
  type YearCell,
} from "@/lib/kpi/dataTable";
import {
  allContinuousExpandableKeys,
  buildContinuousDataTable,
  buildContinuousDataTableCsv,
  continuousAreaKey,
  continuousGroupKey,
  continuousIndicatorKey,
  type ContinuousKpiRow,
  type ContinuousSummaryCell,
  type ContinuousYearCell,
  type ContinuousYearColumn,
} from "@/lib/kpi/dataTableContinuous";
import { yearForYearNo } from "@/lib/kpi/performancePeriods";
import { useT } from "@/lib/i18n/useT";
import { KPI_TYPES, type PerformanceRecord, type PerformanceStatus } from "@/lib/types";
import { cn, formatNumber } from "@/lib/utils";
import { DashboardFilterBar } from "../../dashboard/_dashboard/DashboardFilterBar";
import { DashboardKpiDrawer } from "../../dashboard/_dashboard/DashboardKpiDrawer";
import { GroupTabs } from "../../dashboard/_dashboard/RecordPicker";
import { useDashboardScope } from "../../dashboard/_dashboard/useDashboardScope";

const STATUS_TONE: Record<PerformanceStatus, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  completed: "warning",
};

// KPI and sub-KPI row tints: pale navy, then white, below the grey summary
// rows (see SUMMARY_TONE). The sticky
// name cell carries its own opaque copy (it would otherwise let scrolled cells
// show through), so it follows the row's hover through `group-hover`.
const ROW_TONE = {
  kpi: {
    row: "group bg-[#e8eef7] hover:bg-[#dce5f2]",
    sticky: "bg-[#e8eef7] group-hover:bg-[#dce5f2]",
  },
  sub: {
    row: "group text-on-surface-variant hover:bg-surface-soft/60",
    sticky: "bg-surface-lowest group-hover:bg-surface-soft",
  },
} as const;

function DataTableSetPicker({
  eligibleRecords,
  isAllRecords,
  record,
  onSelectAll,
  onSelectRecord,
}: {
  eligibleRecords: PerformanceRecord[];
  isAllRecords: boolean;
  record: PerformanceRecord | null;
  onSelectAll: () => void;
  onSelectRecord: (recordId: number) => void;
}) {
  const t = useT();
  return (
    <>
      {isAllRecords ? (
        <Badge tone="info">{t("dataTable.allSetsBadge")}</Badge>
      ) : (
        record && (
          <>
            <Badge tone={STATUS_TONE[record.status]}>{record.status}</Badge>
            {record.isHidden && <Badge tone="neutral">Hidden</Badge>}
          </>
        )
      )}
      {eligibleRecords.length > 0 && (
        <Select
          aria-label="Strategic set / performance record"
          value={isAllRecords ? "all" : String(record?.id ?? eligibleRecords[0].id)}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "all") onSelectAll();
            else onSelectRecord(Number(v));
          }}
          className="w-auto min-w-[240px] max-w-[360px]"
        >
          <option value="all">{t("dataTable.allSetsOption")}</option>
          {eligibleRecords.map((r) => (
            <option key={r.id} value={r.id}>
              {`${r.name} (${r.startYear}–${r.endYear} · ${r.status})${r.isHidden ? " (hidden)" : ""}`}
            </option>
          ))}
        </Select>
      )}
    </>
  );
}

/**
 * The dashboard's filtered KPIs as one table: Group → KPI → sub-KPI rows
 * (Topic → Area → Indicator code → KPI → sub-KPI under "Group by: EdPEx"), a
 * column per year of the record (each read as of the selected quarter) and the
 * 5-year target. Selecting "All Strategic Sets (Continuous)" stitches KPI and
 * sub-KPI series across active + completed records by `series_id`.
 */
export function DataTable() {
  const t = useT();
  const scope = useDashboardScope();
  const {
    isAllRecords,
    year,
    quarter,
    groupBy,
    group,
    setFilters,
    recordsQ,
    record,
    kpis,
    kpiTypeItems,
    activeType,
    typed,
    categories,
    groups,
    scoped,
    openQuarters,
    loading,
    isError,
  } = scope;

  const eligibleRecords = useMemo(
    () =>
      (recordsQ.data ?? [])
        .filter((r) => r.status === "active" || r.status === "completed")
        .slice()
        .sort((a, b) => b.startYear - a.startYear || b.id - a.id),
    [recordsQ.data],
  );

  const metricsQ = usePerfMetricsByRecord(isAllRecords ? 0 : (record?.id ?? 0));
  const continuousQ = useContinuousDataTable({ enabled: isAllRecords });
  const kpiTypesQ = useKpiTypes();
  const edpexQ = useEdpexCatalog();

  // Only the EdPEx view splits its groups (topics) by area and indicator code.
  const edpexCatalog = groupBy === "edpex" ? edpexQ.data : undefined;
  const table = useMemo(
    () =>
      buildDataTable({
        kpis: scoped,
        groups,
        categories,
        metrics: metricsByKpi(metricsQ.data ?? []),
        quarter,
        edpexCatalog,
      }),
    [scoped, groups, categories, metricsQ.data, quarter, edpexCatalog],
  );

  const continuousTable = useMemo(() => {
    const payload = continuousQ.data;
    if (!isAllRecords || !payload) return null;
    return buildContinuousDataTable({
      records: payload.records,
      kpis: payload.kpis,
      metrics: payload.metrics,
      categories: payload.categories,
      quarter,
      activeType,
      groupBy,
      activeGroup: group,
      edpexCatalog: edpexQ.data,
    });
  }, [isAllRecords, continuousQ.data, quarter, activeType, groupBy, group, edpexQ.data]);

  const kpiTypeOptions = useMemo(
    () =>
      kpiTypesQ.data
        ?.slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((kt) => ({ id: kt.id, label: kt.kpiTypeName })) ?? KPI_TYPES,
    [kpiTypesQ.data],
  );

  const continuousKpiTypeItems = useMemo(() => {
    if (!continuousTable) return kpiTypeItems;
    return [
      {
        id: ALL_KPI_TYPES,
        label: "All",
        count: continuousTable.totalSeriesCount,
        disabled: continuousTable.totalSeriesCount === 0,
      },
      ...kpiTypeOptions.map((kt) => ({
        id: kt.id,
        label: kt.label,
        count: continuousTable.typeCounts[kt.id] ?? 0,
        disabled: (continuousTable.typeCounts[kt.id] ?? 0) === 0,
      })),
    ];
  }, [continuousTable, kpiTypeItems, kpiTypeOptions]);

  // Groups, areas and indicators open, KPIs closed: the first view is every
  // KPI, without the sub-KPI detail. `collapsed` holds the summary-row keys the
  // user shut; `openKpis` the KPI keys they opened.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [openKpis, setOpenKpis] = useState<Set<string>>(new Set());
  const [continuousCollapsed, setContinuousCollapsed] = useState<Set<string>>(new Set());
  const [continuousOpenKpis, setContinuousOpenKpis] = useState<Set<string>>(new Set());

  const expanded = useMemo(() => {
    const keys = new Set(openKpis);
    for (const key of allExpandableKeys(table)) {
      if (!key.startsWith("k:") && !collapsed.has(key)) keys.add(key);
    }
    return keys;
  }, [table, collapsed, openKpis]);

  const continuousExpanded = useMemo(() => {
    if (!continuousTable) return new Set<string>();
    const keys = new Set(continuousOpenKpis);
    for (const key of allContinuousExpandableKeys(continuousTable, groupBy)) {
      if (!key.startsWith("ck:") && !continuousCollapsed.has(key)) keys.add(key);
    }
    return keys;
  }, [continuousTable, groupBy, continuousCollapsed, continuousOpenKpis]);

  const toggle = (key: string) => {
    if (key.startsWith("k:")) {
      setOpenKpis((s) => flip(s, key));
    } else {
      setCollapsed((s) => flip(s, key));
    }
  };
  const toggleContinuous = (key: string) => {
    if (key.startsWith("ck:")) {
      setContinuousOpenKpis((s) => flip(s, key));
    } else {
      setContinuousCollapsed((s) => flip(s, key));
    }
  };

  const expandAll = () => {
    if (isAllRecords && continuousTable) {
      setContinuousCollapsed(new Set());
      setContinuousOpenKpis(
        new Set(
          allContinuousExpandableKeys(continuousTable, groupBy).filter((k) =>
            k.startsWith("ck:"),
          ),
        ),
      );
      return;
    }
    setCollapsed(new Set());
    setOpenKpis(new Set(allExpandableKeys(table).filter((k) => k.startsWith("k:"))));
  };

  const collapseAll = () => {
    if (isAllRecords && continuousTable) {
      setContinuousCollapsed(
        new Set(
          allContinuousExpandableKeys(continuousTable, groupBy).filter(
            (k) => !k.startsWith("ck:"),
          ),
        ),
      );
      setContinuousOpenKpis(new Set());
      return;
    }
    setCollapsed(new Set(allExpandableKeys(table).filter((k) => !k.startsWith("k:"))));
    setOpenKpis(new Set());
  };

  const yearLabels = Array.from({ length: DATA_TABLE_YEARS }, (_, i) =>
    record
      ? `${t("dataTable.year", { n: i + 1 })} · ${yearForYearNo(record.startYear, i + 1)}`
      : t("dataTable.year", { n: i + 1 }),
  );

  const exportCsv = () => {
    if (isAllRecords && continuousTable) {
      const span =
        continuousTable.spanStart != null && continuousTable.spanEnd != null
          ? `${continuousTable.spanStart}-${continuousTable.spanEnd}`
          : "all";
      downloadCsv(
        `data-table-continuous-${span}-q${quarter}.csv`,
        buildContinuousDataTableCsv(continuousTable, {
          groupBy,
          expanded: continuousExpanded,
        }),
      );
      return;
    }
    downloadCsv(
      `data-table-${record?.startYear ?? ""}-q${quarter}.csv`,
      buildDataTableCsv(table, { expanded, yearLabels }),
    );
  };

  const [selectedDrawer, setSelectedDrawer] = useState<{
    kpiId: number;
    recordId: number;
  } | null>(null);

  const kpiCount = table.reduce((n, g) => n + g.kpis.length, 0);
  const colCount = 3 + DATA_TABLE_YEARS;

  const continuousCount = continuousTable?.flatKpis.length ?? 0;
  const continuousColCount = 2 + (continuousTable?.columns.length ?? 0);

  const pageDescription = isAllRecords
    ? continuousTable && continuousTable.spanStart != null && continuousTable.spanEnd != null
      ? t("dataTable.allSetsDescription", {
          count: continuousTable.records.length,
          start: continuousTable.spanStart,
          end: continuousTable.spanEnd,
        })
      : t("dataTable.loading")
    : record
      ? `${record.name} · ${record.startYear}–${record.endYear}`
      : t("dataTable.loading");

  const activeLoading = isAllRecords ? recordsQ.isLoading || continuousQ.isLoading : loading;
  const activeError = isAllRecords ? recordsQ.isError || continuousQ.isError : isError;

  return (
    <>
      <PageHeader
        title={t("dataTable.title")}
        description={pageDescription}
        actions={
          <div className="flex items-center gap-sm">
            <DataTableSetPicker
              eligibleRecords={eligibleRecords}
              isAllRecords={isAllRecords}
              record={record}
              onSelectAll={() => setFilters({ allRecords: true, group: "all" })}
              onSelectRecord={(recordId) => setFilters({ recordId, group: "all" })}
            />
          </div>
        }
      />

      <DashboardFilterBar
        year={year}
        quarter={quarter}
        startYear={isAllRecords ? undefined : record?.startYear}
        openQuarters={isAllRecords ? [] : openQuarters}
        kpiType={activeType}
        kpiTypeItems={isAllRecords ? continuousKpiTypeItems : kpiTypeItems}
        onChange={setFilters}
        onTypeChange={(type) => setFilters({ type, group: "all" })}
        groupBy={groupBy}
        onGroupByChange={(gb) => setFilters({ groupBy: gb, group: "all" })}
        hideYearSelect={isAllRecords}
      />

      <QueryBoundary isLoading={activeLoading} isError={activeError}>
        {isAllRecords ? (
          !continuousTable || continuousTable.records.length === 0 || continuousTable.totalSeriesCount === 0 ? (
            <Card>
              <EmptyState
                icon="table_chart"
                title={t("dataTable.emptyTitle")}
                message={t("dataTable.emptyMessage")}
              />
            </Card>
          ) : (
            <>
              <Tabs
                items={
                  groupBy === "edpex"
                    ? continuousTable.edpexTabItems
                    : continuousTable.shsTabItems
                }
                active={
                  (groupBy === "edpex"
                    ? continuousTable.edpexTabItems
                    : continuousTable.shsTabItems
                  ).some((item) => item.id === group)
                    ? group
                    : "all"
                }
                onChange={(g) => setFilters({ group: g })}
                className="rounded-lg !border-b-0 bg-surface-lowest px-sm shadow-chrome"
              />

              <Card className="overflow-hidden shadow-chrome !border-0">
                <CardHeader
                  title={t("dataTable.title")}
                  subtitle={
                    groupBy === "category" && continuousTable.referenceRecord
                      ? `${t("dataTable.subtitle", { count: continuousCount, quarter })} · ${t("dataTable.groupedByLatestSet", { start: continuousTable.referenceRecord.startYear, end: continuousTable.referenceRecord.endYear })}`
                      : t("dataTable.subtitle", { count: continuousCount, quarter })
                  }
                  actions={
                    <div className="flex flex-wrap items-center gap-xs">
                      <Button size="sm" variant="ghost" icon="unfold_more" onClick={expandAll}>
                        {t("dataTable.expandAll")}
                      </Button>
                      <Button size="sm" variant="ghost" icon="unfold_less" onClick={collapseAll}>
                        {t("dataTable.collapseAll")}
                      </Button>
                      <Button size="sm" variant="outline" icon="download" onClick={exportCsv}>
                        {t("dataTable.exportCsv")}
                      </Button>
                    </div>
                  }
                />
                <div className="overflow-x-auto scroll-thin">
                  <table className="w-full min-w-[1100px] border-collapse text-body-sm">
                    <thead>
                      <tr>
                        <HeadCell className="sticky left-0 z-10 min-w-[340px] bg-surface-lowest text-left">
                          {t("dataTable.name")}
                        </HeadCell>
                        <HeadCell className="text-left">{t("dataTable.unit")}</HeadCell>
                        {continuousTable.columns.map((col) => (
                          <ContinuousHeadCell key={col.key} col={col} />
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groupBy === "category" ? (
                        continuousTable.shsGroups.length === 0 ? (
                          <tr>
                            <td colSpan={continuousColCount} className="px-lg py-lg text-center text-mute">
                              {t("dataTable.noKpisInGroup")}
                            </td>
                          </tr>
                        ) : (
                          continuousTable.shsGroups.map((g) => {
                            const gOpen = continuousExpanded.has(continuousGroupKey(g.id));
                            return (
                              <Fragment key={g.id}>
                                <ContinuousSummaryRow
                                  level="group"
                                  label={g.label}
                                  kpiCount={g.kpis.length}
                                  cells={g.cells}
                                  columns={continuousTable.columns}
                                  open={gOpen}
                                  onToggle={() => toggleContinuous(continuousGroupKey(g.id))}
                                />
                                {gOpen && (
                                  <ContinuousKpiRows
                                    kpis={g.kpis}
                                    under="group"
                                    expanded={continuousExpanded}
                                    onToggle={toggleContinuous}
                                    onOpenKpi={(kpi) =>
                                      setSelectedDrawer({
                                        kpiId: kpi.latestPerfKpiId,
                                        recordId: kpi.latestRecordId,
                                      })
                                    }
                                  />
                                )}
                              </Fragment>
                            );
                          })
                        )
                      ) : continuousTable.edpexGroups.length === 0 ? (
                        <tr>
                          <td colSpan={continuousColCount} className="px-lg py-lg text-center text-mute">
                            {t("dataTable.noKpisInGroup")}
                          </td>
                        </tr>
                      ) : (
                        continuousTable.edpexGroups.map((g) => {
                          const gOpen = continuousExpanded.has(continuousGroupKey(g.id));
                          const renderKpis = (list: ContinuousKpiRow[], under: ContinuousParent) => (
                            <ContinuousKpiRows
                              kpis={list}
                              under={under}
                              expanded={continuousExpanded}
                              onToggle={toggleContinuous}
                              onOpenKpi={(kpi) =>
                                setSelectedDrawer({
                                  kpiId: kpi.latestPerfKpiId,
                                  recordId: kpi.latestRecordId,
                                })
                              }
                            />
                          );
                          return (
                            <Fragment key={g.id}>
                              <ContinuousSummaryRow
                                level="group"
                                label={g.label}
                                kpiCount={g.kpis.length}
                                cells={g.cells}
                                columns={continuousTable.columns}
                                open={gOpen}
                                onToggle={() => toggleContinuous(continuousGroupKey(g.id))}
                              />
                              {gOpen &&
                                (g.areas
                                  ? g.areas.map((a) => {
                                      const aOpen = continuousExpanded.has(continuousAreaKey(a.id));
                                      return (
                                        <Fragment key={a.id}>
                                          <ContinuousSummaryRow
                                            level="area"
                                            label={a.label}
                                            kpiCount={a.kpis.length}
                                            cells={a.cells}
                                            columns={continuousTable.columns}
                                            open={aOpen}
                                            onToggle={() => toggleContinuous(continuousAreaKey(a.id))}
                                          />
                                          {aOpen &&
                                            a.indicators.map((i) => {
                                              const iOpen = continuousExpanded.has(
                                                continuousIndicatorKey(i.id),
                                              );
                                              return (
                                                <Fragment key={i.id}>
                                                  <ContinuousSummaryRow
                                                    level="indicator"
                                                    label={i.label}
                                                    kpiCount={i.kpis.length}
                                                    cells={i.cells}
                                                    columns={continuousTable.columns}
                                                    open={iOpen}
                                                    onToggle={() =>
                                                      toggleContinuous(continuousIndicatorKey(i.id))
                                                    }
                                                  />
                                                  {iOpen && renderKpis(i.kpis, "indicator")}
                                                </Fragment>
                                              );
                                            })}
                                        </Fragment>
                                      );
                                    })
                                  : renderKpis(g.kpis, "group"))}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )
        ) : !record || kpis.length === 0 || typed.length === 0 ? (
          <Card>
            <EmptyState
              icon="table_chart"
              title={t("dataTable.emptyTitle")}
              message={t("dataTable.emptyMessage")}
            />
          </Card>
        ) : (
          <>
            <GroupTabs scope={scope} />

            <Card className="overflow-hidden shadow-chrome !border-0">
              <CardHeader
                title={t("dataTable.title")}
                subtitle={t("dataTable.subtitle", { count: kpiCount, quarter })}
                actions={
                  <div className="flex flex-wrap items-center gap-xs">
                    <Button size="sm" variant="ghost" icon="unfold_more" onClick={expandAll}>
                      {t("dataTable.expandAll")}
                    </Button>
                    <Button size="sm" variant="ghost" icon="unfold_less" onClick={collapseAll}>
                      {t("dataTable.collapseAll")}
                    </Button>
                    <Button size="sm" variant="outline" icon="download" onClick={exportCsv}>
                      {t("dataTable.exportCsv")}
                    </Button>
                  </div>
                }
              />
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[1100px] border-collapse text-body-sm">
                  <thead>
                    <tr>
                      <HeadCell className="sticky left-0 z-10 min-w-[340px] bg-surface-lowest text-left">
                        {t("dataTable.name")}
                      </HeadCell>
                      <HeadCell className="text-left">{t("dataTable.unit")}</HeadCell>
                      {yearLabels.map((label, i) => (
                        <HeadCell
                          key={label}
                          className={cn("text-right", i + 1 === year && "bg-primary/10 text-on-surface")}
                        >
                          {label}
                        </HeadCell>
                      ))}
                      <HeadCell className="text-right">{t("dataTable.fiveYearTarget")}</HeadCell>
                    </tr>
                  </thead>
                  <tbody>
                    {table.length === 0 && (
                      <tr>
                        <td colSpan={colCount} className="px-lg py-lg text-center text-mute">
                          {t("dataTable.noKpisInGroup")}
                        </td>
                      </tr>
                    )}
                    {table.map((g) => {
                      const gOpen = expanded.has(groupKey(g.id));
                      const kpiRows = (list: DataTableKpi[], under: KpiParent) => (
                        <KpiRows
                          kpis={list}
                          under={under}
                          year={year}
                          expanded={expanded}
                          onToggle={toggle}
                          onOpenKpi={(kpiId) =>
                            setSelectedDrawer({ kpiId, recordId: record.id })
                          }
                        />
                      );
                      return (
                        <Fragment key={g.id}>
                          <SummaryRow
                            level="group"
                            label={g.label}
                            kpiCount={g.kpis.length}
                            years={g.years}
                            year={year}
                            open={gOpen}
                            onToggle={() => toggle(groupKey(g.id))}
                          />
                          {gOpen &&
                            (g.areas
                              ? g.areas.map((a) => {
                                  const aOpen = expanded.has(areaKey(a.id));
                                  return (
                                    <Fragment key={a.id}>
                                      <SummaryRow
                                        level="area"
                                        label={a.label}
                                        kpiCount={a.kpis.length}
                                        years={a.years}
                                        year={year}
                                        open={aOpen}
                                        onToggle={() => toggle(areaKey(a.id))}
                                      />
                                      {aOpen &&
                                        a.indicators.map((i) => {
                                          const iOpen = expanded.has(indicatorKey(i.id));
                                          return (
                                            <Fragment key={i.id}>
                                              <SummaryRow
                                                level="indicator"
                                                label={i.label}
                                                kpiCount={i.kpis.length}
                                                years={i.years}
                                                year={year}
                                                open={iOpen}
                                                onToggle={() => toggle(indicatorKey(i.id))}
                                              />
                                              {iOpen && kpiRows(i.kpis, "indicator")}
                                            </Fragment>
                                          );
                                        })}
                                    </Fragment>
                                  );
                                })
                              : kpiRows(g.kpis, "group"))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}

        <DashboardKpiDrawer
          kpiId={selectedDrawer?.kpiId ?? null}
          recordId={selectedDrawer?.recordId ?? record?.id ?? 0}
          year={isAllRecords ? 5 : year}
          quarter={quarter}
          onClose={() => setSelectedDrawer(null)}
        />
      </QueryBoundary>
    </>
  );
}

// Name-column indent by the row a KPI sits under: flat (All Sets + SHS), a
// group (category view), or an EdPEx indicator code.
const KPI_INDENT = { flat: "pl-xs", group: "pl-md", indicator: "pl-[60px]" } as const;
const SUB_INDENT = { flat: "pl-[56px]", group: "pl-[64px]", indicator: "pl-[112px]" } as const;
type KpiParent = "group" | "indicator";
type ContinuousParent = keyof typeof KPI_INDENT;

const SUMMARY_TONE = {
  group: { bg: "bg-surface-container-highest", indent: "", label: "font-bold uppercase text-label-md" },
  area: { bg: "bg-surface-container", indent: "pl-[24px]", label: "font-semibold" },
  indicator: { bg: "bg-surface-container-low", indent: "pl-[48px]", label: "font-medium" },
} as const;

function ContinuousHeadCell({ col }: { col: ContinuousYearColumn }) {
  const t = useT();
  const title = col.isOverlapping
    ? t("dataTable.overlapIndicator", {
        year: col.calendarYear,
        record: col.recordName,
        yearNo: col.yearNo,
        others: col.overlapRecordNames.join(", "),
      })
    : `${col.recordName} · Year ${col.yearNo}`;
  return (
    <HeadCell className={cn("text-right", col.isOverlapping && "bg-warning/10")}>
      <span className="inline-flex flex-col items-end" title={title}>
        <span className="inline-flex items-center gap-tiny">
          {col.isOverlapping && (
            <Icon name="warning" size={14} className="text-warning" />
          )}
          <span>{col.calendarYear}</span>
        </span>
        {col.isOverlapping && (
          <span className="max-w-[120px] truncate text-[10px] font-normal normal-case tracking-normal text-warning">
            Y{col.yearNo} · {col.recordName}
          </span>
        )}
      </span>
    </HeadCell>
  );
}

/** A group, EdPEx-area or indicator-code row: toggle, KPI count and the
 *  yearly average %. */
function SummaryRow({
  level,
  label,
  kpiCount,
  years,
  year,
  open,
  onToggle,
}: {
  level: keyof typeof SUMMARY_TONE;
  label: string;
  kpiCount: number;
  years: GroupYearCell[];
  year: number;
  open: boolean;
  onToggle: () => void;
}) {
  const tone = SUMMARY_TONE[level];
  return (
    <tr className={tone.bg}>
      <td className={cn("sticky left-0 z-[1] border-b border-hairline px-md py-xs", tone.bg)}>
        <span className={cn("block", tone.indent)}>
          <ToggleName
            open={open}
            onToggle={onToggle}
            label={label}
            className={tone.label}
            suffix={`· ${kpiCount} KPI${kpiCount === 1 ? "" : "s"}`}
          />
        </span>
      </td>
      <td className="border-b border-hairline" />
      {years.map((c) => (
        <td
          key={c.yearNo}
          className={cn(
            "border-b border-hairline px-md py-xs text-right",
            c.yearNo === year && "bg-primary/10",
          )}
        >
          <GroupPct cell={c} />
        </td>
      ))}
      <td className="border-b border-hairline" />
    </tr>
  );
}

function ContinuousSummaryRow({
  level,
  label,
  kpiCount,
  cells,
  columns,
  open,
  onToggle,
}: {
  level: keyof typeof SUMMARY_TONE;
  label: string;
  kpiCount: number;
  cells: ContinuousSummaryCell[];
  columns: ContinuousYearColumn[];
  open: boolean;
  onToggle: () => void;
}) {
  const tone = SUMMARY_TONE[level];
  return (
    <tr className={tone.bg}>
      <td className={cn("sticky left-0 z-[1] border-b border-hairline px-md py-xs", tone.bg)}>
        <span className={cn("block", tone.indent)}>
          <ToggleName
            open={open}
            onToggle={onToggle}
            label={label}
            className={tone.label}
            suffix={`· ${kpiCount} KPI${kpiCount === 1 ? "" : "s"}`}
          />
        </span>
      </td>
      <td className="border-b border-hairline" />
      {cells.map((c, idx) => (
        <td
          key={c.key}
          className={cn(
            "border-b border-hairline px-md py-xs text-right",
            columns[idx]?.isOverlapping && "bg-warning/5",
          )}
        >
          {c.pct == null ? (
            <span className="text-mute">—</span>
          ) : (
            <PctPill pct={c.pct} health={c.health} />
          )}
        </td>
      ))}
    </tr>
  );
}

/** KPI rows, each followed by its sub-KPIs while it is expanded. */
function KpiRows({
  kpis,
  under,
  year,
  expanded,
  onToggle,
  onOpenKpi,
}: {
  kpis: DataTableKpi[];
  under: KpiParent;
  year: number;
  expanded: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onOpenKpi: (kpiId: number) => void;
}) {
  return (
    <>
      {kpis.map((k) => {
        const hasSubs = k.subKpis.length > 0;
        const kOpen = expanded.has(kpiKey(k.id));
        return (
          <Fragment key={k.id}>
            <DataRow
              row={k}
              year={year}
              tone="kpi"
              name={
                <span className={cn("flex items-center gap-xs", KPI_INDENT[under])}>
                  {hasSubs ? (
                    <ChevronButton
                      open={kOpen}
                      onClick={() => onToggle(kpiKey(k.id))}
                      label={k.name}
                    />
                  ) : (
                    <span className="w-6 shrink-0" />
                  )}
                  <span className="w-[52px] shrink-0 font-sans font-medium tabular-nums text-caption-sm text-mute">
                    {k.rankingCode || "—"}
                  </span>
                  <button
                    type="button"
                    className="text-left font-medium text-on-surface hover:underline"
                    onClick={() => onOpenKpi(k.id)}
                  >
                    {k.name}
                  </button>
                  {hasSubs && (
                    <span className="shrink-0 text-caption-sm text-mute">({k.subKpis.length})</span>
                  )}
                </span>
              }
            />
            {kOpen &&
              k.subKpis.map((m) => (
                <DataRow
                  key={`m${m.id}`}
                  row={m}
                  year={year}
                  tone="sub"
                  name={
                    <span className={cn("block text-on-surface-variant", SUB_INDENT[under])}>
                      {m.name}
                    </span>
                  }
                />
              ))}
          </Fragment>
        );
      })}
    </>
  );
}

function ContinuousKpiRows({
  kpis,
  under,
  expanded,
  onToggle,
  onOpenKpi,
}: {
  kpis: ContinuousKpiRow[];
  under: ContinuousParent;
  expanded: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onOpenKpi: (kpi: ContinuousKpiRow) => void;
}) {
  const t = useT();
  return (
    <>
      {kpis.map((k) => {
        const hasSubs = k.subKpis.length > 0;
        const kOpen = expanded.has(k.key);
        const hasLineageChange =
          k.priorNames.length > 0 || k.priorRankingCodes.length > 0;
        return (
          <Fragment key={k.key}>
            <tr className={ROW_TONE.kpi.row}>
              <td
                className={cn(
                  "sticky left-0 z-[1] border-b border-hairline px-md py-xs",
                  ROW_TONE.kpi.sticky,
                )}
              >
                <span className={cn("flex items-center gap-xs", KPI_INDENT[under])}>
                  {hasSubs ? (
                    <ChevronButton
                      open={kOpen}
                      onClick={() => onToggle(k.key)}
                      label={k.name}
                    />
                  ) : (
                    <span className="w-6 shrink-0" />
                  )}
                  <span className="w-[52px] shrink-0 font-sans font-medium tabular-nums text-caption-sm text-mute">
                    {k.rankingCode || "—"}
                  </span>
                  <button
                    type="button"
                    className="text-left font-medium text-on-surface hover:underline"
                    onClick={() => onOpenKpi(k)}
                  >
                    {k.name}
                  </button>
                  {hasLineageChange && (
                    <HoverInfoCard
                      panelWidth={340}
                      closeDelayMs={150}
                      panel={
                        <div className="flex flex-col gap-xs">
                          <p className="text-caption-sm font-bold">
                            {t("dataTable.historyChangesTitle")}
                          </p>
                          <div className="flex flex-col gap-tiny">
                            {k.history.map((h) => (
                              <div key={h.recordId} className="text-caption-sm leading-snug">
                                <span className="font-mono text-cyan-200">
                                  {h.startYear}–{h.endYear}
                                </span>
                                {" · "}
                                <span className="font-sans font-semibold tabular-nums">
                                  {h.rankingCode ?? "—"}
                                </span>
                                {" · "}
                                <span>{h.name}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      }
                    >
                      <button
                        type="button"
                        aria-label={t("dataTable.historyChangesTitle")}
                        className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-mute hover:bg-ink/10 hover:text-on-surface"
                      >
                        <Icon name="info" size={15} />
                      </button>
                    </HoverInfoCard>
                  )}
                  {!k.isInLatestRecord && (
                    <Badge tone="neutral">
                      {t("dataTable.retiredBadge", { span: k.activeSpanLabel })}
                    </Badge>
                  )}
                  {hasSubs && (
                    <span className="shrink-0 text-caption-sm text-mute">
                      ({k.subKpis.length})
                    </span>
                  )}
                </span>
              </td>
              <td className="whitespace-nowrap border-b border-hairline px-md py-xs text-mute">
                {k.unit ?? "—"}
              </td>
              {k.cells.map((c) => (
                <td
                  key={c.key}
                  className="border-b border-hairline px-md py-xs text-right align-top"
                >
                  <ContinuousYearValue
                    cell={c}
                    rowUnit={k.unit}
                    hasUnitChange={k.hasUnitChange}
                  />
                </td>
              ))}
            </tr>
            {kOpen &&
              k.subKpis.map((m) => (
                <tr key={m.key} className={ROW_TONE.sub.row}>
                  <td
                    className={cn(
                      "sticky left-0 z-[1] border-b border-hairline px-md py-xs",
                      ROW_TONE.sub.sticky,
                    )}
                  >
                    <span className={cn("block text-on-surface-variant", SUB_INDENT[under])}>
                      {m.name}
                    </span>
                  </td>
                  <td className="whitespace-nowrap border-b border-hairline px-md py-xs text-mute">
                    {m.unit ?? "—"}
                  </td>
                  {m.cells.map((c) => (
                    <td
                      key={c.key}
                      className="border-b border-hairline px-md py-xs text-right align-top"
                    >
                      <ContinuousYearValue
                        cell={c}
                        rowUnit={m.unit}
                        hasUnitChange={m.hasUnitChange}
                      />
                    </td>
                  ))}
                </tr>
              ))}
          </Fragment>
        );
      })}
    </>
  );
}

function ContinuousYearValue({
  cell,
  rowUnit,
  hasUnitChange,
}: {
  cell: ContinuousYearCell;
  rowUnit: string | null;
  hasUnitChange: boolean;
}) {
  const t = useT();
  if (cell.value == null && cell.target == null) {
    return <span className="text-mute">—</span>;
  }
  const unitDiffers =
    hasUnitChange &&
    cell.unit != null &&
    cell.unit.trim().toLowerCase() !== (rowUnit ?? "").trim().toLowerCase();
  return (
    <span
      className="inline-flex flex-col items-end gap-tiny"
      title={unitDiffers ? t("dataTable.unitChangedNote", { unit: cell.unit! }) : undefined}
    >
      <span className="whitespace-nowrap tabular-nums">
        <span className="font-medium">
          {cell.value == null ? "—" : formatNumber(cell.value, 2)}
        </span>
        <span className="text-mute">
          {" "}
          / {cell.target == null ? "—" : formatNumber(cell.target, 2)}
        </span>
      </span>
      <span className="inline-flex items-center gap-tiny">
        {unitDiffers && (
          <span className="text-[10px] text-warning">{cell.unit}</span>
        )}
        {cell.pct != null && <PctPill pct={cell.pct} health={cell.health} />}
      </span>
    </span>
  );
}

function flip(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

function HeadCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        "whitespace-nowrap border-b border-hairline px-md py-sm text-caption-sm font-medium uppercase tracking-wider text-mute",
        className,
      )}
    >
      {children}
    </th>
  );
}

function ChevronButton({
  open,
  onClick,
  label,
}: {
  open: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      onClick={onClick}
      className="grid h-6 w-6 shrink-0 place-items-center rounded text-mute hover:bg-ink/10 hover:text-on-surface"
    >
      <Icon name={open ? "expand_more" : "chevron_right"} size={18} />
    </button>
  );
}

function ToggleName({
  open,
  onToggle,
  label,
  suffix,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  suffix?: string;
  className?: string;
}) {
  return (
    <span className="flex items-center gap-xs">
      <ChevronButton open={open} onClick={onToggle} label={label} />
      <button type="button" onClick={onToggle} className={cn("text-left text-on-surface", className)}>
        {label}
      </button>
      {suffix && <span className="shrink-0 text-caption-sm text-mute">{suffix}</span>}
    </span>
  );
}

function DataRow({
  row,
  year,
  name,
  tone,
}: {
  row: DataTableRow;
  year: number;
  name: React.ReactNode;
  tone: keyof typeof ROW_TONE;
}) {
  return (
    <tr className={ROW_TONE[tone].row}>
      <td className={cn("sticky left-0 z-[1] border-b border-hairline px-md py-xs", ROW_TONE[tone].sticky)}>
        {name}
      </td>
      <td className="whitespace-nowrap border-b border-hairline px-md py-xs text-mute">
        {row.unit ?? "—"}
      </td>
      {row.years.map((c) => (
        <td
          key={c.yearNo}
          className={cn(
            "border-b border-hairline px-md py-xs text-right align-top",
            c.yearNo === year && "bg-primary/10",
          )}
        >
          <YearValue cell={c} />
        </td>
      ))}
      <td className="whitespace-nowrap border-b border-hairline px-md py-xs text-right">
        {row.fiveYearTarget == null ? "—" : formatNumber(row.fiveYearTarget, 2)}
      </td>
    </tr>
  );
}

function YearValue({ cell }: { cell: YearCell }) {
  if (cell.value == null && cell.target == null) {
    return <span className="text-mute">—</span>;
  }
  return (
    <span className="inline-flex flex-col items-end gap-tiny">
      <span className="whitespace-nowrap tabular-nums">
        <span className="font-medium">{cell.value == null ? "—" : formatNumber(cell.value, 2)}</span>
        <span className="text-mute"> / {cell.target == null ? "—" : formatNumber(cell.target, 2)}</span>
      </span>
      {cell.pct != null && <PctPill pct={cell.pct} health={cell.health} />}
    </span>
  );
}

function GroupPct({ cell }: { cell: GroupYearCell }) {
  return cell.pct == null ? (
    <span className="text-mute">—</span>
  ) : (
    <PctPill pct={cell.pct} health={cell.health} />
  );
}

function PctPill({ pct, health }: { pct: number; health: YearCell["health"] }) {
  const text = `${formatNumber(pct, 1)}%`;
  return health ? (
    <Badge tone={HEALTH_TONE[health]}>{text}</Badge>
  ) : (
    <span className="text-caption-sm text-mute tabular-nums">{text}</span>
  );
}
