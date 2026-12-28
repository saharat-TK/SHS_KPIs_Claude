// Pure model for Data Table "All Strategic Sets (Continuous)" mode.
// Stitches KPIs and sub-KPIs across `active` and `completed` performance
// records by their stable `series_id`, groups SHS views by the latest set's
// categories, and tracks name / ranking-code history across sets.
//
// Runtime imports are limited to pure relative `.ts` modules so tests can load
// this file directly under node's type-stripping.
import type {
  AnnualTarget,
  PerformanceStatus,
  QuarterProgress,
  QuarterlyTargetMode,
} from "@/lib/types";
import { categoryTaxonomyForKpiType } from "./categories.ts";
import {
  ALL_KPI_TYPES,
  categoriesForAllTypes,
  kpiStatusAsOf,
  NO_EDPEX_TOPIC,
  UNCATEGORISED,
  type DashboardGroupBy,
  type DashboardKpi,
} from "./dashboard.ts";
import { DEFAULT_THRESHOLDS, healthOf, type Health } from "./progress.ts";
import { compareKpiRanking } from "./ranking.ts";
import { toCsv, UTF8_BOM } from "../csv.ts";

export const PREVIOUS_SETS_GROUP = "__previous_sets";

export interface ContinuousCategory {
  id: string;
  setId?: number | null;
  kpiType: string;
  label: string;
  sortOrder: number;
}

export interface ContinuousRecord {
  id: number;
  sourceSetId: number;
  name: string;
  startYear: number;
  endYear: number;
  status: PerformanceStatus;
  isHidden?: boolean;
}

export interface ContinuousKpi {
  id: number;
  recordId: number;
  seriesId?: string;
  name: string;
  rankingCode?: string | null;
  kpiType?: string | null;
  categoryId?: string | null;
  routineCategoryId?: string | null;
  unit: string | null;
  edpexTopicId?: string | null;
  edpexAreaId?: string | null;
  edpexIndicatorCode?: string | null;
  thresholdGreen: number | null;
  thresholdAmber: number | null;
  quarterlyTargetMode: QuarterlyTargetMode;
  annualTargets?: AnnualTarget[];
  progress?: QuarterProgress[];
}

export interface ContinuousMetric {
  id: number;
  perfKpiId: number;
  recordId: number;
  seriesId?: string;
  name: string;
  unit: string | null;
  thresholdGreen: number | null;
  thresholdAmber: number | null;
  annualTargets?: AnnualTarget[];
  progress?: QuarterProgress[];
}

export interface ContinuousEdpexCatalogItem {
  id: string;
  name: string;
  areas: { id: string; name: string }[];
}

export interface ContinuousYearColumn {
  key: string;
  recordId: number;
  recordName: string;
  startYear: number;
  endYear: number;
  yearNo: number;
  calendarYear: number;
  isOverlapping: boolean;
  overlapRecordNames: string[];
  csvLabel: string;
}

export interface ContinuousYearCell {
  key: string;
  calendarYear: number;
  recordId: number;
  yearNo: number;
  value: number | null;
  target: number | null;
  pct: number | null;
  health: Health | null;
  unit: string | null;
  rankingCode: string | null;
}

export interface ContinuousKpiHistoryEntry {
  recordId: number;
  recordName: string;
  startYear: number;
  endYear: number;
  rankingCode: string | null;
  name: string;
  unit: string | null;
}

export interface ContinuousSubKpiRow {
  key: string;
  seriesId: string;
  name: string;
  unit: string | null;
  hasUnitChange: boolean;
  cells: ContinuousYearCell[];
}

export interface ContinuousKpiRow {
  key: string;
  seriesId: string;
  latestPerfKpiId: number;
  latestRecordId: number;
  name: string;
  priorNames: string[];
  rankingCode: string | null;
  priorRankingCodes: string[];
  history: ContinuousKpiHistoryEntry[];
  isInLatestRecord: boolean;
  activeSpanLabel: string;
  kpiType: string | null;
  categoryId: string | null;
  routineCategoryId: string | null;
  unit: string | null;
  hasUnitChange: boolean;
  edpexTopicId: string | null;
  edpexAreaId: string | null;
  edpexIndicatorCode: string | null;
  cells: ContinuousYearCell[];
  subKpis: ContinuousSubKpiRow[];
}

export interface ContinuousSummaryCell {
  key: string;
  pct: number | null;
  health: Health | null;
}

export interface ContinuousIndicatorGroup {
  id: string;
  label: string;
  cells: ContinuousSummaryCell[];
  kpis: ContinuousKpiRow[];
}

export interface ContinuousAreaGroup {
  id: string;
  label: string;
  cells: ContinuousSummaryCell[];
  kpis: ContinuousKpiRow[];
  indicators: ContinuousIndicatorGroup[];
}

export interface ContinuousTopicGroup {
  id: string;
  label: string;
  cells: ContinuousSummaryCell[];
  kpis: ContinuousKpiRow[];
  areas?: ContinuousAreaGroup[];
}

export interface ContinuousTabItem {
  id: string;
  label: string;
  count: number;
}

export interface ContinuousDataTable {
  records: ContinuousRecord[];
  referenceRecord: ContinuousRecord | null;
  columns: ContinuousYearColumn[];
  /** All merged KPI rows for the active KPI type (sorted naturally A–Z by No.). */
  flatKpis: ContinuousKpiRow[];
  /** Populated when groupBy === "category" (SHS, grouped by latest set categories). */
  shsGroups: ContinuousTopicGroup[];
  shsTabItems: ContinuousTabItem[];
  /** Populated only when groupBy === "edpex". */
  edpexGroups: ContinuousTopicGroup[];
  edpexTabItems: ContinuousTabItem[];
  typeCounts: Record<string, number>;
  totalSeriesCount: number;
  spanStart: number | null;
  spanEnd: number | null;
}

const NAME_ORDER = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const NO_EDPEX_AREA = "#none";
const NO_INDICATOR_CODE = "#nocode";

const isEligible = (r: ContinuousRecord) => r.status === "active" || r.status === "completed";

/** Build dynamic B.E. calendar-year columns across eligible records.
 *  Overlapping years keep separate columns per record and record overlap metadata. */
export function buildContinuousColumns(records: ContinuousRecord[]): ContinuousYearColumn[] {
  const eligible = records
    .filter(isEligible)
    .slice()
    .sort((a, b) => a.startYear - b.startYear || a.id - b.id);

  const raw: Omit<ContinuousYearColumn, "isOverlapping" | "overlapRecordNames" | "csvLabel">[] = [];
  for (const r of eligible) {
    for (let yearNo = 1; yearNo <= 5; yearNo++) {
      const calendarYear = r.startYear + yearNo - 1;
      raw.push({
        key: `${r.id}:${yearNo}`,
        recordId: r.id,
        recordName: r.name,
        startYear: r.startYear,
        endYear: r.endYear,
        yearNo,
        calendarYear,
      });
    }
  }

  raw.sort(
    (a, b) =>
      a.calendarYear - b.calendarYear || a.startYear - b.startYear || a.recordId - b.recordId,
  );

  const recordsByYear = new Map<number, { id: number; name: string }[]>();
  for (const col of raw) {
    const list = recordsByYear.get(col.calendarYear) ?? [];
    if (!list.some((x) => x.id === col.recordId)) {
      list.push({ id: col.recordId, name: col.recordName });
    }
    recordsByYear.set(col.calendarYear, list);
  }

  return raw.map((col) => {
    const covering = recordsByYear.get(col.calendarYear) ?? [];
    const overlapRecordNames = covering
      .filter((x) => x.id !== col.recordId)
      .map((x) => x.name);
    const isOverlapping = overlapRecordNames.length > 0;
    return {
      ...col,
      isOverlapping,
      overlapRecordNames,
      csvLabel: isOverlapping
        ? `${col.calendarYear} (${col.recordName})`
        : String(col.calendarYear),
    };
  });
}

function asDashboardKpi(k: {
  id: number;
  name: string;
  unit: string | null;
  thresholdGreen: number | null;
  thresholdAmber: number | null;
  quarterlyTargetMode: QuarterlyTargetMode;
  annualTargets?: AnnualTarget[];
  progress?: QuarterProgress[];
}): DashboardKpi {
  return { ...k, categoryId: null };
}

function summarizeCells(
  columns: ContinuousYearColumn[],
  members: ContinuousKpiRow[],
): ContinuousSummaryCell[] {
  return columns.map((col, idx) => {
    const vals = members
      .map((m) => m.cells[idx]?.pct ?? null)
      .filter((v): v is number => v != null);
    const pct =
      vals.length === 0 ? null : vals.reduce((sum, v) => sum + v, 0) / vals.length;
    return {
      key: col.key,
      pct,
      health: pct == null ? null : healthOf(pct, DEFAULT_THRESHOLDS),
    };
  });
}

function pickReferenceRecord(records: ContinuousRecord[]): ContinuousRecord | null {
  if (records.length === 0) return null;
  const active = records.filter((r) => r.status === "active");
  if (active.length > 0) return active[active.length - 1];
  return records[records.length - 1];
}

export function buildContinuousDataTable(args: {
  records: ContinuousRecord[];
  kpis: ContinuousKpi[];
  metrics: ContinuousMetric[];
  categories?: ContinuousCategory[];
  quarter: number;
  activeType: string;
  groupBy: DashboardGroupBy;
  activeGroup: string;
  edpexCatalog?: ContinuousEdpexCatalogItem[];
}): ContinuousDataTable {
  const { quarter, activeType, groupBy, activeGroup, edpexCatalog } = args;
  const allCategories = args.categories ?? [];
  const records = args.records
    .filter(isEligible)
    .slice()
    .sort((a, b) => a.startYear - b.startYear || a.id - b.id);
  const referenceRecord = pickReferenceRecord(records);
  const recordById = new Map(records.map((r) => [r.id, r]));
  const columns = buildContinuousColumns(records);

  const metricsByPerfKpi = new Map<number, ContinuousMetric[]>();
  for (const m of args.metrics) {
    if (!recordById.has(m.recordId)) continue;
    const list = metricsByPerfKpi.get(m.perfKpiId) ?? [];
    list.push(m);
    metricsByPerfKpi.set(m.perfKpiId, list);
  }

  const bySeries = new Map<string, ContinuousKpi[]>();
  for (const k of args.kpis) {
    if (!recordById.has(k.recordId)) continue;
    const sid = (k.seriesId ?? "").trim() || `kpi:${k.id}`;
    const list = bySeries.get(sid) ?? [];
    list.push(k);
    bySeries.set(sid, list);
  }

  const allMerged: ContinuousKpiRow[] = [];
  for (const [seriesId, instances] of bySeries.entries()) {
    const sorted = instances.slice().sort((a, b) => {
      const ra = recordById.get(a.recordId)!;
      const rb = recordById.get(b.recordId)!;
      return ra.startYear - rb.startYear || ra.id - rb.id || a.id - b.id;
    });
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    const firstRec = recordById.get(first.recordId)!;
    const latestRec = recordById.get(latest.recordId)!;
    const byRecord = new Map(sorted.map((k) => [k.recordId, k]));

    const latestName = latest.name.trim();
    const priorNames = [
      ...new Set(
        sorted
          .slice(0, -1)
          .map((k) => k.name.trim())
          .filter((n) => n && n.toLowerCase() !== latestName.toLowerCase()),
      ),
    ];

    const latestCode = (latest.rankingCode ?? "").trim() || null;
    const priorRankingCodes = [
      ...new Set(
        sorted
          .slice(0, -1)
          .map((k) => (k.rankingCode ?? "").trim())
          .filter((c) => c && c !== latestCode),
      ),
    ];

    const history: ContinuousKpiHistoryEntry[] = sorted.map((inst) => {
      const rec = recordById.get(inst.recordId)!;
      return {
        recordId: rec.id,
        recordName: rec.name,
        startYear: rec.startYear,
        endYear: rec.endYear,
        rankingCode: (inst.rankingCode ?? "").trim() || null,
        name: inst.name,
        unit: inst.unit ?? null,
      };
    });

    const isInLatestRecord =
      referenceRecord != null && sorted.some((k) => k.recordId === referenceRecord.id);
    const activeSpanLabel = `${firstRec.startYear}–${latestRec.endYear}`;

    const unitSet = new Set(
      sorted.map((k) => (k.unit ?? "").trim().toLowerCase()).filter(Boolean),
    );

    const cells: ContinuousYearCell[] = columns.map((col) => {
      const inst = byRecord.get(col.recordId);
      if (!inst) {
        return {
          key: col.key,
          calendarYear: col.calendarYear,
          recordId: col.recordId,
          yearNo: col.yearNo,
          value: null,
          target: null,
          pct: null,
          health: null,
          unit: null,
          rankingCode: null,
        };
      }
      const s = kpiStatusAsOf(asDashboardKpi(inst), col.yearNo, quarter);
      return {
        key: col.key,
        calendarYear: col.calendarYear,
        recordId: col.recordId,
        yearNo: col.yearNo,
        value: s.value,
        target: s.quarterTarget,
        pct: s.pct,
        health: s.health,
        unit: inst.unit ?? null,
        rankingCode: inst.rankingCode ?? null,
      };
    });

    const metricBySeries = new Map<
      string,
      { metric: ContinuousMetric; parentMode: QuarterlyTargetMode }[]
    >();
    for (const inst of sorted) {
      const subs = metricsByPerfKpi.get(inst.id) ?? [];
      for (const m of subs) {
        const msid = (m.seriesId ?? "").trim() || `m:${m.id}`;
        const list = metricBySeries.get(msid) ?? [];
        list.push({ metric: m, parentMode: inst.quarterlyTargetMode });
        metricBySeries.set(msid, list);
      }
    }

    const subKpis: ContinuousSubKpiRow[] = [];
    for (const [mSeriesId, mEntries] of metricBySeries.entries()) {
      const mSorted = mEntries.slice().sort((a, b) => {
        const ra = recordById.get(a.metric.recordId)!;
        const rb = recordById.get(b.metric.recordId)!;
        return ra.startYear - rb.startYear || ra.id - rb.id || a.metric.id - b.metric.id;
      });
      const mLatest = mSorted[mSorted.length - 1].metric;
      const mByRecord = new Map(mSorted.map((e) => [e.metric.recordId, e]));
      const mUnitSet = new Set(
        mSorted.map((e) => (e.metric.unit ?? "").trim().toLowerCase()).filter(Boolean),
      );
      const mCells: ContinuousYearCell[] = columns.map((col) => {
        const entry = mByRecord.get(col.recordId);
        if (!entry) {
          return {
            key: col.key,
            calendarYear: col.calendarYear,
            recordId: col.recordId,
            yearNo: col.yearNo,
            value: null,
            target: null,
            pct: null,
            health: null,
            unit: null,
            rankingCode: null,
          };
        }
        const s = kpiStatusAsOf(
          asDashboardKpi({
            ...entry.metric,
            quarterlyTargetMode: entry.parentMode,
          }),
          col.yearNo,
          quarter,
        );
        return {
          key: col.key,
          calendarYear: col.calendarYear,
          recordId: col.recordId,
          yearNo: col.yearNo,
          value: s.value,
          target: s.quarterTarget,
          pct: s.pct,
          health: s.health,
          unit: entry.metric.unit ?? null,
          rankingCode: null,
        };
      });
      subKpis.push({
        key: `cm:${seriesId}:${mSeriesId}`,
        seriesId: mSeriesId,
        name: mLatest.name,
        unit: mLatest.unit ?? null,
        hasUnitChange: mUnitSet.size > 1,
        cells: mCells,
      });
    }
    subKpis.sort((a, b) => NAME_ORDER.compare(a.name, b.name));

    allMerged.push({
      key: continuousKpiKey(seriesId),
      seriesId,
      latestPerfKpiId: latest.id,
      latestRecordId: latest.recordId,
      name: latest.name,
      priorNames,
      rankingCode: latestCode,
      priorRankingCodes,
      history,
      isInLatestRecord,
      activeSpanLabel,
      kpiType: latest.kpiType ?? null,
      categoryId: latest.categoryId ?? null,
      routineCategoryId: latest.routineCategoryId ?? null,
      unit: latest.unit ?? null,
      hasUnitChange: unitSet.size > 1,
      edpexTopicId: latest.edpexTopicId ?? null,
      edpexAreaId: latest.edpexAreaId ?? null,
      edpexIndicatorCode: latest.edpexIndicatorCode ?? null,
      cells,
      subKpis,
    });
  }

  const typeCounts: Record<string, number> = {};
  for (const k of allMerged) {
    if (k.kpiType) typeCounts[k.kpiType] = (typeCounts[k.kpiType] ?? 0) + 1;
  }

  const typed = (
    activeType === ALL_KPI_TYPES
      ? allMerged
      : allMerged.filter((k) => k.kpiType === activeType)
  )
    .slice()
    .sort((a, b) => compareKpiRanking(a, b, "asc"));

  const spanStart = columns.length > 0 ? columns[0].calendarYear : null;
  const spanEnd = columns.length > 0 ? columns[columns.length - 1].calendarYear : null;

  // SHS mode in "All": group by the latest reference set's categories.
  if (groupBy !== "edpex") {
    const refSetId = referenceRecord?.sourceSetId ?? null;
    const rawRefCats =
      refSetId == null
        ? []
        : allCategories
            .filter((c) => c.setId === refSetId)
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    const orderedRefCats = categoriesForAllTypes(rawRefCats);
    const refCatById = new Map(orderedRefCats.map((c) => [c.id, c]));
    const refByTaxonomyLabel = new Map<string, string>();
    for (const c of orderedRefCats) {
      const key = `${c.kpiType}:${c.label.trim().toLowerCase()}`;
      if (!refByTaxonomyLabel.has(key)) refByTaxonomyLabel.set(key, c.id);
    }
    const allCatById = new Map(allCategories.map((c) => [c.id, c]));

    const buckets = new Map<string, ContinuousKpiRow[]>();
    const addToBucket = (bucketId: string, row: ContinuousKpiRow) => {
      const list = buckets.get(bucketId) ?? [];
      list.push(row);
      buckets.set(bucketId, list);
    };

    for (const k of typed) {
      const taxonomy = categoryTaxonomyForKpiType(k.kpiType ?? "");
      const rawCatId = taxonomy === "routine" ? k.routineCategoryId : k.categoryId;

      if (k.isInLatestRecord) {
        addToBucket(rawCatId && refCatById.has(rawCatId) ? rawCatId : UNCATEGORISED, k);
      } else {
        const oldCat = rawCatId ? allCatById.get(rawCatId) : undefined;
        const matchedRefId = oldCat
          ? refByTaxonomyLabel.get(`${taxonomy}:${oldCat.label.trim().toLowerCase()}`)
          : undefined;
        addToBucket(matchedRefId ?? PREVIOUS_SETS_GROUP, k);
      }
    }

    const allShsGroups: ContinuousTopicGroup[] = [];
    for (const cat of orderedRefCats) {
      const list = buckets.get(cat.id);
      if (!list || list.length === 0) continue;
      list.sort((a, b) => compareKpiRanking(a, b, "asc"));
      allShsGroups.push({
        id: cat.id,
        label: cat.label,
        cells: summarizeCells(columns, list),
        kpis: list,
      });
    }

    const prevList = buckets.get(PREVIOUS_SETS_GROUP);
    if (prevList && prevList.length > 0) {
      prevList.sort((a, b) => compareKpiRanking(a, b, "asc"));
      allShsGroups.push({
        id: PREVIOUS_SETS_GROUP,
        label: "Previous sets / Other categories",
        cells: summarizeCells(columns, prevList),
        kpis: prevList,
      });
    }

    const uncatList = buckets.get(UNCATEGORISED);
    if (uncatList && uncatList.length > 0) {
      uncatList.sort((a, b) => compareKpiRanking(a, b, "asc"));
      allShsGroups.push({
        id: UNCATEGORISED,
        label: "Uncategorised",
        cells: summarizeCells(columns, uncatList),
        kpis: uncatList,
      });
    }

    const shsTabItems: ContinuousTabItem[] = [
      { id: "all", label: "All Groups", count: typed.length },
      ...allShsGroups.map((g) => ({ id: g.id, label: g.label, count: g.kpis.length })),
    ];

    const shsGroups =
      activeGroup !== "all" && allShsGroups.some((g) => g.id === activeGroup)
        ? allShsGroups.filter((g) => g.id === activeGroup)
        : allShsGroups;

    return {
      records,
      referenceRecord,
      columns,
      flatKpis: typed,
      shsGroups,
      shsTabItems,
      edpexGroups: [],
      edpexTabItems: [],
      typeCounts,
      totalSeriesCount: allMerged.length,
      spanStart,
      spanEnd,
    };
  }

  // EdPEx mode in "All": global Topic → Area → Indicator code hierarchy.
  const catalog = edpexCatalog ?? [];
  const topicById = new Map(catalog.map((t) => [t.id, t]));
  const topicOrder = new Map(catalog.map((t, i) => [t.id, i]));
  const byTopic = new Map<string, ContinuousKpiRow[]>();

  for (const k of typed) {
    const tid = k.edpexTopicId && topicById.has(k.edpexTopicId) ? k.edpexTopicId : NO_EDPEX_TOPIC;
    const list = byTopic.get(tid) ?? [];
    list.push(k);
    byTopic.set(tid, list);
  }

  const orderedTopicIds = [...byTopic.keys()].sort((a, b) => {
    if (a === NO_EDPEX_TOPIC) return 1;
    if (b === NO_EDPEX_TOPIC) return -1;
    return (topicOrder.get(a) ?? 999) - (topicOrder.get(b) ?? 999) || NAME_ORDER.compare(a, b);
  });

  const buildIndicators = (
    areaId: string,
    inArea: ContinuousKpiRow[],
  ): ContinuousIndicatorGroup[] => {
    const codeOf = (k: ContinuousKpiRow) => k.edpexIndicatorCode?.trim() ?? "";
    const codes = [...new Set(inArea.map(codeOf).filter(Boolean))].sort(NAME_ORDER.compare);
    const groups: ContinuousIndicatorGroup[] = [
      ...codes.map((c) => {
        const list = inArea
          .filter((k) => codeOf(k) === c)
          .sort((a, b) => compareKpiRanking(a, b, "asc"));
        return { id: `${areaId}|${c}`, label: c, cells: summarizeCells(columns, list), kpis: list };
      }),
      (() => {
        const list = inArea
          .filter((k) => !codeOf(k))
          .sort((a, b) => compareKpiRanking(a, b, "asc"));
        return {
          id: `${areaId}${NO_INDICATOR_CODE}`,
          label: "No indicator code",
          cells: summarizeCells(columns, list),
          kpis: list,
        };
      })(),
    ];
    return groups.filter((i) => i.kpis.length > 0);
  };

  const allEdpexGroups: ContinuousTopicGroup[] = orderedTopicIds.map((tid) => {
    const members = (byTopic.get(tid) ?? []).sort((a, b) => compareKpiRanking(a, b, "asc"));
    const topic = tid === NO_EDPEX_TOPIC ? undefined : topicById.get(tid);
    const label = topic ? `${topic.id} ${topic.name}` : "No EdPEx topic";
    const group: ContinuousTopicGroup = {
      id: tid,
      label,
      cells: summarizeCells(columns, members),
      kpis: members,
    };
    if (topic) {
      const known = new Set(topic.areas.map((a) => a.id));
      const areas: ContinuousAreaGroup[] = [
        ...topic.areas.map((a) => {
          const inArea = members.filter((k) => k.edpexAreaId === a.id);
          return {
            id: a.id,
            label: `${a.id} ${a.name}`,
            cells: summarizeCells(columns, inArea),
            kpis: inArea,
            indicators: buildIndicators(a.id, inArea),
          };
        }),
        (() => {
          const inArea = members.filter((k) => !k.edpexAreaId || !known.has(k.edpexAreaId));
          return {
            id: `${topic.id}${NO_EDPEX_AREA}`,
            label: "No EdPEx area",
            cells: summarizeCells(columns, inArea),
            kpis: inArea,
            indicators: buildIndicators(`${topic.id}${NO_EDPEX_AREA}`, inArea),
          };
        })(),
      ].filter((a) => a.kpis.length > 0);
      group.areas = areas;
    }
    return group;
  });

  const edpexTabItems: ContinuousTabItem[] = [
    { id: "all", label: "All Groups", count: typed.length },
    ...allEdpexGroups.map((g) => ({ id: g.id, label: g.label, count: g.kpis.length })),
  ];

  const edpexGroups =
    activeGroup !== "all" && allEdpexGroups.some((g) => g.id === activeGroup)
      ? allEdpexGroups.filter((g) => g.id === activeGroup)
      : allEdpexGroups;

  return {
    records,
    referenceRecord,
    columns,
    flatKpis: typed,
    shsGroups: [],
    shsTabItems: [],
    edpexGroups,
    edpexTabItems,
    typeCounts,
    totalSeriesCount: allMerged.length,
    spanStart,
    spanEnd,
  };
}

export const continuousGroupKey = (id: string) => `cg:${id}`;
export const continuousAreaKey = (id: string) => `ca:${id}`;
export const continuousIndicatorKey = (id: string) => `ci:${id}`;
export const continuousKpiKey = (seriesId: string) => `ck:${seriesId}`;

export function allContinuousExpandableKeys(
  table: ContinuousDataTable,
  groupBy: DashboardGroupBy,
): string[] {
  if (groupBy !== "edpex") {
    return table.shsGroups.flatMap((g) => [
      continuousGroupKey(g.id),
      ...g.kpis.filter((k) => k.subKpis.length > 0).map((k) => k.key),
    ]);
  }
  return table.edpexGroups.flatMap((g) => [
    continuousGroupKey(g.id),
    ...(g.areas ?? []).flatMap((a) => [
      continuousAreaKey(a.id),
      ...a.indicators.map((i) => continuousIndicatorKey(i.id)),
    ]),
    ...g.kpis.filter((k) => k.subKpis.length > 0).map((k) => k.key),
  ]);
}

const num = (v: number | null) => (v == null ? "" : String(Math.round(v * 100) / 100));

export function buildContinuousDataTableCsv(
  table: ContinuousDataTable,
  opts: { groupBy: DashboardGroupBy; expanded: ReadonlySet<string> },
): string {
  const { groupBy, expanded } = opts;
  const colHeaders = table.columns.flatMap((c) => [
    `${c.csvLabel} Value`,
    `${c.csvLabel} Target`,
    `${c.csvLabel} %`,
  ]);
  const cellValues = (cells: ContinuousYearCell[]) =>
    cells.flatMap((c) => [num(c.value), num(c.target), num(c.pct)]);
  const summaryValues = (cells: ContinuousSummaryCell[]) =>
    cells.flatMap((c) => ["", "", num(c.pct)]);

  const rows: (string | number)[][] = [];

  if (groupBy !== "edpex") {
    const header = ["Level", "Group", "No.", "Name", "Unit", ...colHeaders];
    for (const g of table.shsGroups) {
      rows.push(["Group", g.label, "", g.label, "", ...summaryValues(g.cells)]);
      if (!expanded.has(continuousGroupKey(g.id))) continue;
      for (const k of g.kpis) {
        rows.push([
          "KPI",
          g.label,
          k.rankingCode ?? "",
          k.name,
          k.unit ?? "",
          ...cellValues(k.cells),
        ]);
        if (!expanded.has(k.key)) continue;
        for (const m of k.subKpis) {
          rows.push(["Sub-KPI", g.label, "", m.name, m.unit ?? "", ...cellValues(m.cells)]);
        }
      }
    }
    return UTF8_BOM + toCsv(header, rows) + "\n";
  }

  const header = ["Level", "Group", "Area", "Indicator", "No.", "Name", "Unit", ...colHeaders];
  const pushKpis = (path: [string, string, string], kpis: ContinuousKpiRow[]) => {
    for (const k of kpis) {
      rows.push([
        "KPI",
        ...path,
        k.rankingCode ?? "",
        k.name,
        k.unit ?? "",
        ...cellValues(k.cells),
      ]);
      if (!expanded.has(k.key)) continue;
      for (const m of k.subKpis) {
        rows.push(["Sub-KPI", ...path, "", m.name, m.unit ?? "", ...cellValues(m.cells)]);
      }
    }
  };

  for (const g of table.edpexGroups) {
    rows.push(["Group", g.label, "", "", "", g.label, "", ...summaryValues(g.cells)]);
    if (!expanded.has(continuousGroupKey(g.id))) continue;
    if (!g.areas) {
      pushKpis([g.label, "", ""], g.kpis);
      continue;
    }
    for (const a of g.areas) {
      rows.push(["Area", g.label, a.label, "", "", a.label, "", ...summaryValues(a.cells)]);
      if (!expanded.has(continuousAreaKey(a.id))) continue;
      for (const i of a.indicators) {
        rows.push([
          "Indicator",
          g.label,
          a.label,
          i.label,
          "",
          i.label,
          "",
          ...summaryValues(i.cells),
        ]);
        if (expanded.has(continuousIndicatorKey(i.id))) {
          pushKpis([g.label, a.label, i.label], i.kpis);
        }
      }
    }
  }
  return UTF8_BOM + toCsv(header, rows) + "\n";
}
