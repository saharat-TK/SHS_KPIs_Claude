"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Card,
  CardHeader,
  CardBody,
  Button,
  QueryBoundary,
  EmptyState,
  CountUp,
  Icon,
  SegmentedControl,
  AchievementTrendChart,
  TargetVsActualChart,
} from "@/components/ui";
import { useAuth } from "@/lib/auth/AuthContext";
import { useT } from "@/lib/i18n/useT";
import {
  categoryDetail,
  issuesAsOf,
  needsAttention,
  quarterOverQuarterDelta,
  quarterSeries,
  recordingMix,
  statusesAsOf,
  summarize,
  targetsMet,
  yearSeries,
} from "@/lib/kpi/dashboard";
import { formatDate } from "@/lib/utils";
import { DashboardFilterBar } from "./DashboardFilterBar";
import { useDashboardScope } from "./useDashboardScope";
import { GroupTabs, RecordPicker } from "./RecordPicker";
import { HeadlineStats, type HeadlineQuickFilter } from "./HeadlineStats";
import { NeedsAttentionCard } from "./NeedsAttentionCard";
import { KpiDetailTable, type DetailStatusFilter } from "./KpiDetailTable";
import { IssuesTable } from "./IssuesTable";
import { StrategyScorecards } from "./StrategyScorecards";
import { DashboardKpiDrawer } from "./DashboardKpiDrawer";
import type { DashboardView } from "./useDashboardFilters";

export function Dashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const t = useT();
  const scope = useDashboardScope();
  const breakdownRef = useRef<HTMLDivElement>(null);

  const {
    year,
    quarter,
    groupBy,
    view,
    setFilters,
    recordsQ,
    record,
    kpis,
    kpiTypeItems,
    activeType,
    typed,
    categories,
    groups,
    activeGroup,
    scoped,
    openQuarters,
    loading,
    isError,
  } = scope;

  const [selectedKpiId, setSelectedKpiId] = useState<number | null>(null);
  const [tableStatusFilter, setTableStatusFilter] = useState<DetailStatusFilter>("all");

  const openKpi = (kpiId: number) => setSelectedKpiId(kpiId);

  const jumpToTable = (filter: HeadlineQuickFilter | "watch") => {
    setTableStatusFilter(filter);
    setFilters({ view: "table" });
    window.requestAnimationFrame(() => {
      breakdownRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const statuses = useMemo(() => statusesAsOf(scoped, year, quarter), [scoped, year, quarter]);
  const summary = useMemo(() => summarize(statuses), [statuses]);
  const targets = useMemo(() => targetsMet(statuses), [statuses]);
  const recording = useMemo(() => recordingMix(scoped, year, quarter), [scoped, year, quarter]);
  const attention = useMemo(() => needsAttention(scoped, year, quarter), [scoped, year, quarter]);
  const issues = useMemo(() => issuesAsOf(scoped, year, quarter), [scoped, year, quarter]);

  const rawTrend = useMemo(
    () => quarterSeries(scoped, activeGroup === "all" ? categories : [], year),
    [scoped, categories, activeGroup, year],
  );
  const trendLines = useMemo(
    () =>
      rawTrend.lines.map((l) =>
        l.key === "overall" ? { ...l, label: t("dashboard.charts.overall") } : l,
      ),
    [rawTrend.lines, t],
  );

  const byCategoryDetail = useMemo(
    () => categoryDetail(typed, categories, year, quarter),
    [typed, categories, year, quarter],
  );
  const byYear = useMemo(
    () => yearSeries(scoped, quarter, record?.startYear ?? 0),
    [scoped, quarter, record?.startYear],
  );

  const welcomeName = user.name.trim().replace(/\s+/g, " ");
  const welcomeTitle = t("dashboard.welcome", { name: welcomeName });

  if (!recordsQ.isLoading && !recordsQ.isError && !record) {
    return (
      <>
        <PageHeader
          title={welcomeTitle}
          description={t("dashboard.subtitleFallback")}
        />
        <Card className="rounded-xl border border-black/[0.07] shadow-card">
          <EmptyState
            icon="assessment"
            title={t("dashboard.noActiveRecordTitle")}
            message={t("dashboard.noActiveRecordMessage")}
            action={
              <Button
                icon="arrow_forward"
                onClick={() => router.push("/kpi-management/performance")}
              >
                {t("dashboard.performanceRecordsCta")}
              </Button>
            }
          />
        </Card>
      </>
    );
  }

  const currentQuarterAchievement = rawTrend.rows.find((r) => r.quarter === `Q${quarter}`)?.overall;
  const achievementDelta = quarterOverQuarterDelta(rawTrend.rows, quarter);

  const achievementByQuarterCard = (
    <Card className="flex flex-col rounded-xl border border-black/[0.07] shadow-card animate-fade-up">
      <CardHeader
        title={t("dashboard.charts.achievementByQuarter")}
        subtitle={
          trendLines.length > 1 ? t("dashboard.charts.legendHint") : undefined
        }
        className="border-b-black/[0.06]"
      />
      <CardBody className="flex flex-1 flex-col pt-sm">
        <div className="mb-md flex flex-wrap items-end gap-sm">
          <span className="text-display-lg font-bold leading-none text-on-surface tabular-nums">
            {typeof currentQuarterAchievement === "number" ? (
              <CountUp value={currentQuarterAchievement} suffix="%" />
            ) : (
              "—"
            )}
          </span>
          {achievementDelta != null && (
            <span
              className={`inline-flex items-center gap-xs rounded-full px-sm py-tiny text-caption-sm font-medium ${
                achievementDelta > 0
                  ? "bg-success/10 text-success"
                  : achievementDelta < 0
                    ? "bg-error-container text-on-error-container"
                    : "bg-surface-container text-mute"
              }`}
            >
              <Icon
                name={
                  achievementDelta > 0
                    ? "trending_up"
                    : achievementDelta < 0
                      ? "trending_down"
                      : "trending_flat"
                }
                size={14}
              />
              <span>
                {achievementDelta > 0 ? "+" : ""}
                {achievementDelta}%
              </span>
            </span>
          )}
          <span className="text-caption-sm text-mute">
            {quarter === 1
              ? t("dashboard.charts.firstQuarterOfYear")
              : achievementDelta != null
                ? t("dashboard.charts.vsPriorQuarter", { q: quarter - 1 })
                : t("dashboard.charts.noPriorData")}
          </span>
        </div>
        <div className="mt-auto">
          <AchievementTrendChart
            data={rawTrend.rows}
            xKey="quarter"
            lines={trendLines}
            activeKey={`Q${quarter}`}
            targetLabel={t("dashboard.charts.targetLine")}
          />
        </div>
      </CardBody>
    </Card>
  );

  const fiveYearTrajectoryCard = (
    <Card className="flex flex-col rounded-xl border border-black/[0.07] shadow-card animate-fade-up [animation-delay:60ms]">
      <CardHeader
        title={t("dashboard.charts.fiveYearTrajectory")}
        subtitle={t("dashboard.charts.fiveYearSubtitle", { q: quarter })}
        className="border-b-black/[0.06]"
      />
      <CardBody className="flex flex-1 flex-col pt-sm">
        <div className="mt-auto">
          <TargetVsActualChart
            data={byYear}
            achievedLabel={t("dashboard.charts.achieved")}
            targetLabel={t("dashboard.charts.target")}
          />
        </div>
      </CardBody>
    </Card>
  );

  const showScorecards =
    activeGroup === "all" && view === "scorecards" && byCategoryDetail.length > 0;

  return (
    <>
      <PageHeader
        title={welcomeTitle}
        description={
          record
            ? `${record.name} · ${record.startYear}–${record.endYear}${
                record.lastSyncedAt
                  ? ` · ${t("dashboard.syncedAt", { date: formatDate(record.lastSyncedAt) })}`
                  : ""
              }`
            : t("common.loading")
        }
        actions={
          <div className="flex flex-wrap items-center gap-sm">
            <RecordPicker scope={scope} />
            <Button
              variant="outline"
              iconRight="chevron_right"
              className="h-[36px] rounded-lg"
              onClick={() => record && router.push(`/kpi-management/performance/${record.id}`)}
            >
              {t("dashboard.openRecord")}
            </Button>
          </div>
        }
      />

      <DashboardFilterBar
        year={year}
        quarter={quarter}
        startYear={record?.startYear}
        openQuarters={openQuarters}
        kpiType={activeType}
        kpiTypeItems={kpiTypeItems}
        onChange={setFilters}
        onTypeChange={(type) => {
          setTableStatusFilter("all");
          setFilters({ type, group: "all" });
        }}
        groupBy={groupBy}
        onGroupByChange={(gb) => {
          setTableStatusFilter("all");
          setFilters({ groupBy: gb, group: "all" });
        }}
      />

      <QueryBoundary isLoading={loading} isError={isError}>
        {kpis.length === 0 ? (
          <Card className="rounded-xl border border-black/[0.07] shadow-card">
            <EmptyState
              icon="stacked_bar_chart"
              title={t("dashboard.noKpisTitle")}
              message={t("dashboard.noKpisMessage")}
            />
          </Card>
        ) : typed.length === 0 ? (
          <Card className="rounded-xl border border-black/[0.07] shadow-card">
            <EmptyState
              icon="filter_alt_off"
              title={t("dashboard.noKpisOfTypeTitle")}
              message={t("dashboard.noKpisOfTypeMessage", {
                count: kpis.length,
                type: activeType,
              })}
            />
          </Card>
        ) : (
          <>
            <GroupTabs scope={scope} />

            <HeadlineStats
              targets={targets}
              summary={summary}
              recording={recording}
              onQuickFilter={jumpToTable}
            />

            <div className="grid grid-cols-1 gap-md lg:grid-cols-2 xl:grid-cols-[1fr_1fr_340px]">
              {achievementByQuarterCard}
              {fiveYearTrajectoryCard}
              <NeedsAttentionCard
                items={attention}
                onOpenKpi={openKpi}
                onViewAll={jumpToTable}
              />
            </div>

            <div ref={breakdownRef} className="scroll-mt-[132px] flex flex-col gap-md">
              <div className="flex flex-col gap-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-heading-lg text-on-surface">
                    {t("dashboard.breakdown.title")}
                  </h2>
                  <p className="text-caption-sm text-mute">
                    {t("dashboard.breakdown.subtitle", {
                      count: statuses.length,
                      year,
                      quarter,
                    })}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-sm">
                  {activeGroup === "all" && byCategoryDetail.length > 0 && (
                    <SegmentedControl
                      items={[
                        { id: "scorecards", label: t("dashboard.breakdown.viewScorecards") },
                        { id: "table", label: t("dashboard.breakdown.viewTable") },
                      ]}
                      active={view}
                      onChange={(id) => setFilters({ view: id as DashboardView })}
                      ariaLabel={t("dashboard.breakdown.title")}
                      selectionStyle="sliding"
                      className="h-[36px]"
                    />
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    iconRight="chevron_right"
                    className="h-[36px] rounded-lg"
                    onClick={() =>
                      record && router.push(`/kpi-management/performance/${record.id}`)
                    }
                  >
                    {t("dashboard.breakdown.recordProgress")}
                  </Button>
                </div>
              </div>

              {showScorecards ? (
                <StrategyScorecards
                  rows={byCategoryDetail}
                  onSelect={(g) => setFilters({ group: g })}
                  onOpenKpi={openKpi}
                />
              ) : (
                <Card className="overflow-hidden rounded-xl border border-black/[0.07] shadow-card animate-fade-up">
                  <KpiDetailTable
                    statuses={statuses}
                    groups={groups}
                    quarter={quarter}
                    onOpenKpi={openKpi}
                    statusFilter={tableStatusFilter}
                    onStatusFilterChange={setTableStatusFilter}
                  />
                </Card>
              )}
            </div>

            <Card className="overflow-hidden rounded-xl border border-black/[0.07] shadow-card animate-fade-up">
              <CardHeader
                title={t("dashboard.issues.title")}
                subtitle={t("dashboard.issues.subtitle", {
                  count: issues.length,
                  year,
                  quarter,
                })}
                className="border-b-black/[0.06]"
              />
              <IssuesTable rows={issues} onOpenKpi={openKpi} />
            </Card>

            <DashboardKpiDrawer
              kpiId={selectedKpiId}
              recordId={record?.id ?? 0}
              year={year}
              quarter={quarter}
              onClose={() => setSelectedKpiId(null)}
            />
          </>
        )}
      </QueryBoundary>
    </>
  );
}
