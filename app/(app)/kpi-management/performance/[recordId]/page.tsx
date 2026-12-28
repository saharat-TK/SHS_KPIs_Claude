"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  PageHeader,
  Card,
  Table,
  Th,
  Td,
  Tr,
  Button,
  Badge,
  Tabs,
  SegmentedControl,
  QueryBoundary,
  EmptyState,
  Field,
  Select,
  SearchInput,
  HoverInfoCard,
  healthOf,
  HEALTH_LABEL,
} from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { RequirePermission } from "@/components/shell/Guard";
import { useBreadcrumbLabel } from "@/components/shell/BreadcrumbLabels";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  usePerformanceRecord,
  usePerfKpis,
  useKpiCategories,
  useKpiTypes,
  usePerformancePeriods,
  useSyncPerformanceRecord,
  useRecomputeFromDataSources,
  useRecordApprovals,
  useCommittees,
  useCommitteeMemberships,
} from "@/lib/data/hooks";
import { approvalLockForState } from "@/lib/kpi/approvalWorkflow";
import {
  categoriesOfType,
  categoryIdForKpiType,
  categoryTaxonomyForKpiType,
} from "@/lib/kpi/categories";
import {
  openPeriodSummary,
  openQuartersForYear,
  PERFORMANCE_YEAR_COUNT,
} from "@/lib/kpi/performancePeriods";
import {
  targetForYear,
  currentValueForYear,
  percentOfTarget,
  HEALTH_TONE,
} from "@/lib/kpi/progress";
import { compareKpiRanking } from "@/lib/kpi/ranking";
import { formatDate, formatNumber, cn } from "@/lib/utils";
import { KPI_TYPES, type PerformanceStatus } from "@/lib/types";
import { PerfKpiDetailDrawer } from "./kpis/[perfKpiId]/PerfKpiDetail";

const STATUS_TONE: Record<PerformanceStatus, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  completed: "warning",
};
const FALLBACK_TYPE_LABELS = new Map<string, string>(
  KPI_TYPES.map((type) => [type.id, type.label]),
);
// Every column but KPI Name reads one step quieter: 90% of the table's
// body-sm (16.25px). Badges carry their own size and are unaffected.
const SECONDARY_CELL = "text-[14.625px]";
const STICKY_NO_COL =
  "w-[76px] min-w-[76px] max-w-[76px] whitespace-nowrap md:sticky md:left-0 bg-surface-lowest";
const STICKY_NAME_COL =
  "min-w-[280px] max-w-[440px] md:sticky md:left-[76px] bg-surface-lowest md:after:pointer-events-none md:after:absolute md:after:inset-y-0 md:after:right-0 md:after:w-px md:after:bg-hairline md:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)]";
type SortKey = "ranking" | "name" | "annualTarget" | "currentProgress" | "approvalLock";
type SortState = { key: SortKey; dir: "asc" | "desc" };

export default function PerformanceRecordPage() {
  return (
    <RequirePermission action="view_dashboards">
      <PerformanceRecordDetail />
    </RequirePermission>
  );
}

/** Info icon beside the page title. It replaces a full-width line of text that
 *  every visitor had to read past: the note is one hover (or Tab) away, in the
 *  same dark-cyan card the KPI detail page uses for its own ⓘ. The panel is
 *  interactive with a short close delay so the pointer can reach "KPIs Library". */
function ReadOnlyDefinitionsInfo({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  return (
    <HoverInfoCard
      panelWidth={320}
      closeDelayMs={200}
      panelInteractive
      panel={
        <div className="flex flex-col gap-sm">
          <p className="text-body-sm font-bold leading-snug">Definitions are read-only</p>
          <p className="text-caption-sm">
            KPI and sub-KPI definitions here are read-only. Edit them in the{" "}
            <button
              type="button"
              className="text-cyan-200 underline hover:text-white"
              onClick={onOpenLibrary}
            >
              KPIs Library
            </button>
            , then use <span className="font-bold">Sync from Library</span> to pull the changes
            in (entered progress is preserved).
          </p>
        </div>
      }
    >
      <button
        type="button"
        aria-label="About read-only KPI definitions"
        title="About read-only KPI definitions"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-mute hover:bg-surface-soft hover:text-on-surface"
      >
        <Icon name="info" size={18} />
      </button>
    </HoverInfoCard>
  );
}

function PerformanceRecordDetail() {
  const router = useRouter();
  const { can, role, user } = useAuth();
  const params = useParams<{ recordId: string }>();
  const recordId = Number(params.recordId);

  const recordQ = usePerformanceRecord(recordId);
  const kpisQ = usePerfKpis(recordId);
  const record = recordQ.data;
  const categoriesQ = useKpiCategories(record?.sourceSetId, { enabled: !!record });
  const kpiTypesQ = useKpiTypes();
  const committeesQ = useCommittees();
  const membershipsQ = useCommitteeMemberships();
  const periodsQ = usePerformancePeriods(recordId);
  const sync = useSyncPerformanceRecord();
  const recompute = useRecomputeFromDataSources();

  useBreadcrumbLabel(`/kpi-management/performance/${recordId}`, recordQ.data?.name);

  const [cat, setCat] = useState<string>("all");
  const [selectedKpiType, setSelectedKpiType] = useState<string>("strategic");
  const [committeeFilter, setCommitteeFilter] = useState<string>("all");
  const [kpiQuery, setKpiQuery] = useState("");
  // Rows start sorted by No. (natural A–Z, unranked last); a header click changes it.
  const [sort, setSort] = useState<SortState | null>({ key: "ranking", dir: "asc" });
  // Clicking a KPI row opens its full editable detail in a right-side drawer
  // instead of navigating away.
  const [selectedKpiId, setSelectedKpiId] = useState<number | null>(null);
  // Drives both the Annual Target / Current Progress columns and the approval
  // lookups below; the quarter selector stays approval-only.
  const [selectedYear, setSelectedYear] = useState(1);
  const [approvalQuarter, setApprovalQuarter] = useState(1);

  const categories = useMemo(() => categoriesQ.data ?? [], [categoriesQ.data]);
  const kpis = useMemo(() => kpisQ.data ?? [], [kpisQ.data]);
  const kpiTypes = useMemo(() => kpiTypesQ.data ?? [], [kpiTypesQ.data]);
  const committees = useMemo(() => committeesQ.data ?? [], [committeesQ.data]);
  const kpiTypeById = useMemo(
    () => new Map(kpiTypes.map((type) => [type.id, type])),
    [kpiTypes],
  );
  const kpiTypeOptions = useMemo(
    () =>
      kpiTypesQ.data
        ?.slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((type) => ({ id: type.id, label: type.kpiTypeName })) ?? KPI_TYPES,
    [kpiTypesQ.data],
  );
  const activeKpiType = kpiTypeOptions.some((type) => type.id === selectedKpiType)
    ? selectedKpiType
    : "strategic";
  // KPI count per committee across the whole record (before any type/category
  // filtering) so each card's badge stays stable as the table filters change.
  const committeeKpiCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const k of kpis) {
      if (k.committeeId)
        counts.set(k.committeeId, (counts.get(k.committeeId) ?? 0) + 1);
    }
    return counts;
  }, [kpis]);
  // Admins/reviewers/viewers oversee every committee, so the rail stays
  // unrestricted for them. A "committee"-role user only sees the committee(s)
  // they belong to — keyed by facultyId (not the session's single,
  // arbitrarily-picked user.committeeId), mirroring
  // resolvePositionFromMemberships in lib/kpi/approvalWorkflow.ts.
  const isCommitteeRestricted = role === "committee";
  const myCommitteeIds = useMemo(() => {
    if (!isCommitteeRestricted) return null; // null = unrestricted
    return new Set(
      (membershipsQ.data ?? [])
        .filter((m) => m.facultyId === user.facultyId)
        .map((m) => m.committeeId),
    );
  }, [isCommitteeRestricted, membershipsQ.data, user.facultyId]);
  // A committee-role user with no membership rows is a data anomaly, not a
  // normal case — fall back to the unrestricted view rather than leaving them
  // with a broken, empty rail.
  const restrictionActive = isCommitteeRestricted && !!myCommitteeIds && myCommitteeIds.size > 0;
  const defaultRestrictedCommitteeId = useMemo(
    () => [...(myCommitteeIds ?? [])].sort()[0] ?? null,
    [myCommitteeIds],
  );
  // A restricted user must never actually be scoped to "all" — the raw
  // committeeFilter state still defaults to "all" (there's no card to select
  // it from for them), so resolve it to their first committee instead.
  const effectiveCommitteeFilter =
    restrictionActive && committeeFilter === "all"
      ? (defaultRestrictedCommitteeId ?? "all")
      : committeeFilter;
  const selectableCommittees = useMemo(
    () =>
      restrictionActive
        ? committees.filter((c) => myCommitteeIds!.has(c.id))
        : committees,
    [committees, restrictionActive, myCommitteeIds],
  );
  const typeLabel = (id: string) =>
    kpiTypeById.get(id)?.kpiTypeName ?? FALLBACK_TYPE_LABELS.get(id) ?? id;
  const isAdmin = can("configure_kpis");
  const recordIsActive = record?.status === "active";
  const q1Approvals = useRecordApprovals(recordId, selectedYear, 1);
  const q2Approvals = useRecordApprovals(recordId, selectedYear, 2);
  const q3Approvals = useRecordApprovals(recordId, selectedYear, 3);
  const q4Approvals = useRecordApprovals(recordId, selectedYear, 4);
  const approvalQueries = [q1Approvals, q2Approvals, q3Approvals, q4Approvals];
  const approvalsByQuarter = useMemo(
    () => ({
      1: new Map((q1Approvals.data ?? []).map((a) => [a.perfKpiId, a])),
      2: new Map((q2Approvals.data ?? []).map((a) => [a.perfKpiId, a])),
      3: new Map((q3Approvals.data ?? []).map((a) => [a.perfKpiId, a])),
      4: new Map((q4Approvals.data ?? []).map((a) => [a.perfKpiId, a])),
    }),
    [q1Approvals.data, q2Approvals.data, q3Approvals.data, q4Approvals.data],
  );
  const approvalsLoading = approvalQueries.some((q) => q.isLoading);

  const periods = periodsQ.data ?? [];
  const { openCount } = openPeriodSummary(periods);
  const openByYear = Array.from({ length: PERFORMANCE_YEAR_COUNT }, (_, i) => i + 1)
    .map((yearNo) => {
      const qs = openQuartersForYear(periods, yearNo);
      return qs.length ? `Y${yearNo} ${qs.map((q) => `Q${q}`).join(", ")}` : null;
    })
    .filter(Boolean)
    .join(" · ");

  const activeCategories = useMemo(
    () =>
      categoriesOfType(categories, categoryTaxonomyForKpiType(activeKpiType)),
    [categories, activeKpiType],
  );

  // Committee and KPI type narrow the KPI pool first; the category tabs and
  // their counts operate on that intersection.
  const committeeScoped = useMemo(
    () =>
      effectiveCommitteeFilter === "all"
        ? kpis
        : kpis.filter((k) => k.committeeId === effectiveCommitteeFilter),
    [kpis, effectiveCommitteeFilter],
  );
  const typeScoped = useMemo(
    () => committeeScoped.filter((k) => k.kpiType === activeKpiType),
    [committeeScoped, activeKpiType],
  );
  const tabs = useMemo(() => {
    const categoryTabs = activeCategories
      .map((category) => ({
        id: category.id,
        label: category.label,
        count: typeScoped.filter(
          (kpi) => categoryIdForKpiType(kpi, activeKpiType) === category.id,
        ).length,
      }))
      .filter((tab) => effectiveCommitteeFilter === "all" || tab.count > 0);
    return [{ id: "all", label: "All", count: typeScoped.length }, ...categoryTabs];
  }, [activeCategories, typeScoped, activeKpiType, effectiveCommitteeFilter]);
  // Falls back to "all" whenever the active category's tab isn't in the list
  // above — e.g. it disappeared after switching to a committee/type with no
  // KPIs left in that category.
  const activeCat = tabs.some((tab) => tab.id === cat) ? cat : "all";
  const rows = useMemo(() => {
    const catRows =
      activeCat === "all"
        ? typeScoped
        : typeScoped.filter(
            (kpi) => categoryIdForKpiType(kpi, activeKpiType) === activeCat,
          );
    const q = kpiQuery.trim().toLowerCase();
    if (!q) return catRows;
    return catRows.filter(
      (kpi) =>
        kpi.name.toLowerCase().includes(q) ||
        (kpi.rankingCode ?? "").toLowerCase().includes(q),
    );
  }, [typeScoped, activeCat, activeKpiType, kpiQuery]);
  const selectedTypeTotal = useMemo(
    () => kpis.filter((kpi) => kpi.kpiType === activeKpiType).length,
    [kpis, activeKpiType],
  );
  const approvalLockForKpi = useCallback((kpiId: number) => {
    const selectedLock = approvalLockForState(
      approvalsByQuarter[approvalQuarter as 1 | 2 | 3 | 4].get(kpiId)?.state,
    );
    if (selectedLock?.locked) return { quarter: approvalQuarter, lock: selectedLock };

    return ([1, 2, 3, 4] as const)
      .filter((quarter) => quarter !== approvalQuarter)
      .map((quarter) => ({
        quarter,
        lock: approvalLockForState(approvalsByQuarter[quarter].get(kpiId)?.state),
      }))
      .find((item) => item.lock?.locked);
  }, [approvalQuarter, approvalsByQuarter]);
  const sortedRows = useMemo(() => {
    if (!sort) return rows;

    if (sort.key === "ranking") {
      return [...rows].sort((left, right) => compareKpiRanking(left, right, sort.dir));
    }

    const valueFor = (kpi: (typeof rows)[number]): string | number | null => {
      switch (sort.key) {
        case "ranking":
          return kpi.rankingCode ?? null;
        case "name":
          return kpi.name;
        case "annualTarget":
          return targetForYear(kpi.annualTargets, selectedYear);
        case "currentProgress":
          return currentValueForYear(kpi.progress, selectedYear);
        case "approvalLock": {
          const approvalLock = approvalLockForKpi(kpi.id);
          return approvalLock?.lock?.locked
            ? `${approvalLock.quarter}:${approvalLock.lock.label}`
            : null;
        }
      }
    };

    return [...rows].sort((left, right) => {
      const leftValue = valueFor(left);
      const rightValue = valueFor(right);

      // Missing values always follow populated values, regardless of direction.
      if (leftValue == null) return rightValue == null ? 0 : 1;
      if (rightValue == null) return -1;

      const comparison =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue), undefined, {
              sensitivity: "base",
              numeric: true,
            });
      return sort.dir === "asc" ? comparison : -comparison;
    });
  }, [rows, sort, selectedYear, approvalLockForKpi]);
  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );

  return (
    <>
      <PageHeader
        title={record ? record.name : "Performance Record"}
        titleAdornment={
          <>
            <ReadOnlyDefinitionsInfo onOpenLibrary={() => router.push("/kpi-management/library")} />
            {/* Only admins ever receive hidden records from the API. */}
            {record?.isHidden && <Badge tone="neutral">Hidden</Badge>}
          </>
        }
        description={
          record
            ? `${record.startYear}–${record.endYear} · ${record.status}${
                record.lastSyncedAt ? ` · synced ${formatDate(record.lastSyncedAt)}` : ""
              }`
            : "Loading…"
        }
        actions={
          <>
            <Button
              variant="ghost"
              icon="arrow_back"
              onClick={() => router.push("/kpi-management/performance")}
            >
              All Records
            </Button>
            {isAdmin && (
              <Button
                variant="outline"
                icon="sync"
                className="rounded-lg"
                disabled={sync.isPending || !recordIsActive}
                title={recordIsActive ? undefined : "Only active records can sync from the library"}
                onClick={() => sync.mutate(recordId)}
              >
                {sync.isPending ? "Syncing…" : "Sync from Library"}
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="outline"
                icon="database"
                className="rounded-lg"
                disabled={recompute.isPending || !recordIsActive}
                title={
                  recordIsActive
                    ? "Recompute the values that data sources feed into this record"
                    : "Only active records can receive data-source updates"
                }
                onClick={() => recompute.mutate(recordId)}
              >
                {recompute.isPending ? "Recomputing…" : "Recompute from Data Sources"}
              </Button>
            )}
          </>
        }
      />

      <div className="rounded-lg bg-surface-lowest shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-sm border-b border-hairline/70 px-md py-sm text-label-md">
          <div className="flex flex-wrap items-center gap-sm">
            <Icon name="event_available" size={18} className="text-stone" />
            <Badge tone={openCount > 0 ? "success" : "neutral"}>{openCount} / 20 open</Badge>
            <span className="text-mute">
              {openCount > 0
                ? `Recording open: ${openByYear}`
                : "No recording periods are open."}
            </span>
          </div>
          {isAdmin && (
            <span className="text-body-sm text-stone">
              Manage open/closed quarters from Records list → Recording periods.
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-md px-md py-md">
          <div className="flex flex-col gap-xs">
            <span className="text-label-md text-on-surface">KPI Type</span>
            <SegmentedControl
              items={kpiTypeOptions}
              active={activeKpiType}
              onChange={(typeId) => {
                setSelectedKpiType(typeId);
                setCat("all");
              }}
              ariaLabel="KPI type"
              selectionStyle="sliding"
              className="h-[36px]"
            />
          </div>
          <Field label="Committee">
            <Select
              value={effectiveCommitteeFilter}
              disabled={restrictionActive && selectableCommittees.length <= 1}
              onChange={(e) => {
                setCommitteeFilter(e.target.value);
                setCat("all");
              }}
              className="h-[36px] w-full sm:w-auto sm:min-w-[220px] sm:max-w-[300px] rounded-lg"
            >
              {!restrictionActive && (
                <option value="all">All Committees ({kpis.length})</option>
              )}
              {selectableCommittees.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({committeeKpiCounts.get(c.id) ?? 0})
                </option>
              ))}
            </Select>
          </Field>
          <div aria-hidden="true" className="hidden self-stretch border-l border-hairline/70 lg:block" />
          <div className="flex flex-nowrap items-end gap-md">
            <Field label="Year">
              <Select
                value={String(selectedYear)}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-[36px] w-auto min-w-[130px] rounded-lg"
              >
                {[1, 2, 3, 4, 5].map((yearNo) => (
                  <option key={yearNo} value={yearNo}>
                    {record ? `Year ${yearNo} · ${record.startYear + yearNo - 1}` : `Year ${yearNo}`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Quarter">
              <Select
                value={String(approvalQuarter)}
                onChange={(e) => setApprovalQuarter(Number(e.target.value))}
                className="h-[36px] w-auto min-w-[110px] rounded-lg"
              >
                {[1, 2, 3, 4].map((quarterNo) => (
                  <option key={quarterNo} value={quarterNo}>
                    Quarter {quarterNo}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-full sm:w-[220px] xl:ml-auto xl:w-[250px]">
            <SearchInput
              placeholder="Search KPI…"
              value={kpiQuery}
              onChange={(e) => setKpiQuery(e.target.value)}
              className="h-[36px] rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="min-w-0 flex flex-col gap-md">
        <Tabs items={tabs} active={activeCat} onChange={setCat} variant="filled" />

        <Card elevated className="min-w-0 w-full overflow-hidden">
        <QueryBoundary isLoading={kpisQ.isLoading} isError={kpisQ.isError}>
          {rows.length === 0 ? (
            <EmptyState
              title={
                selectedTypeTotal === 0
                  ? `No ${typeLabel(activeKpiType)} KPIs in this record`
                  : "No KPIs match these filters"
              }
              message={
                selectedTypeTotal === 0
                  ? `This performance record contains no KPIs assigned the ${typeLabel(activeKpiType)} type.`
                  : kpiQuery.trim()
                    ? "Try a different search term, committee, or category."
                    : "Try a different committee or category."
              }
            />
          ) : (
            <Table className="min-w-[980px]">
              <colgroup>
                <col style={{ width: "76px" }} />
                <col style={{ minWidth: "280px" }} />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <Th
                    sortable
                    sortDir={sort?.key === "ranking" ? sort.dir : null}
                    onSort={() => toggleSort("ranking")}
                    className={cn(STICKY_NO_COL, "md:z-20")}
                  >
                    No.
                  </Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "name" ? sort.dir : null}
                    onSort={() => toggleSort("name")}
                    className={cn(STICKY_NAME_COL, "whitespace-nowrap md:z-20")}
                  >
                    KPI Name
                  </Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "annualTarget" ? sort.dir : null}
                    onSort={() => toggleSort("annualTarget")}
                    align="right"
                    className="whitespace-nowrap"
                  >
                    Annual Target
                  </Th>
                  <Th align="center" className="whitespace-nowrap">Unit</Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "currentProgress" ? sort.dir : null}
                    onSort={() => toggleSort("currentProgress")}
                    align="center"
                    className="whitespace-nowrap"
                  >
                    Current Progress
                  </Th>
                  <Th align="center" className="whitespace-nowrap">Sub-KPIs</Th>
                  <Th align="center" className="whitespace-nowrap">Roll-up</Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "approvalLock" ? sort.dir : null}
                    onSort={() => toggleSort("approvalLock")}
                    align="center"
                    className="whitespace-nowrap"
                  >
                    Approval Lock
                  </Th>
                  <Th align="right" className="whitespace-nowrap">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((k) => {
                  const approvalLock = approvalLockForKpi(k.id);
                  // Target/current for the selected year. Current = the latest
                  // quarter with a value; percent is against the ANNUAL target,
                  // so a mid-year KPI reads proportionally low by design.
                  const annualTarget = targetForYear(k.annualTargets, selectedYear);
                  const current = currentValueForYear(k.progress, selectedYear);
                  const pct = percentOfTarget(current, annualTarget);
                  const hasTh = k.thresholdGreen != null && k.thresholdAmber != null;
                  const health =
                    hasTh && pct != null
                      ? healthOf(pct, {
                          green: k.thresholdGreen!,
                          amber: k.thresholdAmber!,
                        })
                      : null;
                  return (
                    <Tr key={k.id} className="group" onClick={() => setSelectedKpiId(k.id)}>
                      <Td
                        className={cn(
                          SECONDARY_CELL,
                          STICKY_NO_COL,
                          "font-sans font-medium tabular-nums md:z-10 group-hover:bg-surface-soft transition-colors",
                        )}
                      >
                        {k.rankingCode ? (
                          k.rankingCode
                        ) : (
                          <span className="text-caption-sm text-mute">—</span>
                        )}
                      </Td>
                      <Td
                        className={cn(
                          STICKY_NAME_COL,
                          "text-[15px] font-medium md:z-10 group-hover:bg-surface-soft transition-colors",
                        )}
                      >
                        {k.name}
                      </Td>
                      <Td align="right" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        {annualTarget == null ? "—" : formatNumber(annualTarget, 2)}
                      </Td>
                      <Td align="center" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        {k.unit || "—"}
                      </Td>
                      <Td align="center" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        {current == null ? (
                          <span className="text-caption-sm text-mute">—</span>
                        ) : (
                          <div className="flex items-center justify-center gap-sm">
                            <span>{formatNumber(current, 2)}</span>
                            {pct != null && (
                              // Badge takes no title, so the status label rides
                              // on a wrapper for hover/screen-reader text.
                              <span title={health ? HEALTH_LABEL[health] : undefined}>
                                <Badge tone={health ? HEALTH_TONE[health] : "neutral"}>
                                  {formatNumber(pct, 0)}%
                                </Badge>
                              </span>
                            )}
                          </div>
                        )}
                      </Td>
                      <Td align="center" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>{k.metricCount ?? 0}</Td>
                      <Td align="center" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        <Badge tone={k.hasChildren ? "info" : "neutral"}>
                          {k.hasChildren ? "computed" : "direct entry"}
                        </Badge>
                      </Td>
                      <Td align="center" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        {approvalsLoading ? (
                          <span className="text-caption-sm text-mute">Loading…</span>
                        ) : approvalLock?.lock?.locked ? (
                          <Badge tone={approvalLock.lock.tone}>
                            <Icon name={approvalLock.lock.icon} size={15} />
                            Q{approvalLock.quarter}: {approvalLock.lock.label}
                          </Badge>
                        ) : (
                          <span className="text-caption-sm text-mute">—</span>
                        )}
                      </Td>
                      <Td align="right" className={cn(SECONDARY_CELL, "whitespace-nowrap")}>
                        <button
                          aria-label={approvalLock?.lock?.locked ? "View progress" : "Record progress"}
                          title={approvalLock?.lock?.locked ? "View progress" : "Record progress"}
                          className="rounded p-xs text-mute hover:bg-surface-soft hover:text-on-surface"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedKpiId(k.id);
                          }}
                        >
                          <Icon name={approvalLock?.lock?.locked ? "visibility" : "edit_note"} size={18} />
                        </button>
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </QueryBoundary>
        </Card>
      </div>

      <PerfKpiDetailDrawer
        recordId={recordId}
        perfKpiId={selectedKpiId ?? 0}
        open={selectedKpiId != null}
        onClose={() => setSelectedKpiId(null)}
      />
    </>
  );
}
