// Cross-set KPI and sub-KPI lineage helpers.
//
// Each KPI (and sub-KPI) carries a stable UUID `series_id` that survives
// strategic-set cloning, ranking code/number changes, category moves, and
// wording updates.
//
// No runtime imports: tests load this file directly under node's type-stripping.

export const SERIES_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only active and completed performance records participate in cross-set history. */
export const ELIGIBLE_HISTORY_RECORD_STATUSES = new Set(["active", "completed"]);

export function isValidSeriesId(value: unknown): value is string {
  return typeof value === "string" && SERIES_ID_PATTERN.test(value.trim());
}

/** Validate an optional client-supplied seriesId UUID. */
export function normaliseSeriesId(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Invalid seriesId format" };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!SERIES_ID_PATTERN.test(trimmed)) {
    return { ok: false, error: "Invalid seriesId format" };
  }
  return { ok: true, value: trimmed.toLowerCase() };
}

/**
 * Order strategic sets topologically so every parent (`clonedFromSetId`) comes
 * before sets cloned from it. Safely handles missing parents and cycles.
 */
export function orderSetsParentFirst<
  T extends { id: number; clonedFromSetId: number | null },
>(sets: T[]): T[] {
  const byId = new Map<number, T>(sets.map((s) => [Number(s.id), s]));
  const state = new Map<number, 1 | 2>(); // 1 = visiting, 2 = done
  const ordered: T[] = [];

  const sorted = [...sets].sort((a, b) => Number(a.id) - Number(b.id));
  function visit(set: T) {
    const id = Number(set.id);
    if (state.has(id)) return;
    state.set(id, 1);
    const parentId = set.clonedFromSetId == null ? null : Number(set.clonedFromSetId);
    if (parentId != null && byId.has(parentId)) {
      visit(byId.get(parentId)!);
    }
    state.set(id, 2);
    ordered.push(set);
  }
  for (const s of sorted) visit(s);
  return ordered;
}

function buildUniqueSeriesMap<T extends { seriesId?: string | null }>(
  rows: T[],
  keyFn: (row: T) => string,
): Map<string, string> {
  const counts = new Map<string, number>();
  const seriesByKey = new Map<string, string>();
  for (const row of rows) {
    const key = keyFn(row);
    const sid = row.seriesId?.trim();
    if (!key || !sid) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    seriesByKey.set(key, sid);
  }
  const unique = new Map<string, string>();
  for (const [key, count] of counts.entries()) {
    if (count === 1) unique.set(key, seriesByKey.get(key)!);
  }
  return unique;
}

export interface SeriesMatchItem {
  id: number;
  name: string;
  catalogCode?: string | null;
  seriesId?: string | null;
}

/**
 * Pure matching helper for cloned KPIs/metrics back to their parent set/KPI.
 * Prefers an unambiguous `catalogCode` match, then an unambiguous trimmed
 * case-insensitive `name` match. Never reuses a `seriesId` already claimed in
 * the child scope. Unmatched rows call `makeId()`.
 */
export function matchClonedSeriesIds(
  childRows: SeriesMatchItem[],
  parentRows: SeriesMatchItem[],
  makeId: () => string,
): Map<number, string> {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  const parentByCode = buildUniqueSeriesMap(parentRows, (r) => norm(r.catalogCode));
  const parentByName = buildUniqueSeriesMap(parentRows, (r) => norm(r.name));

  const used = new Set<string>();
  for (const row of childRows) {
    if (row.seriesId?.trim()) used.add(row.seriesId.trim());
  }

  const assigned = new Map<number, string>();
  for (const row of childRows) {
    if (row.seriesId?.trim()) continue;
    const byCode = parentByCode.get(norm(row.catalogCode));
    const byName = parentByName.get(norm(row.name));
    const candidate =
      byCode && !used.has(byCode)
        ? byCode
        : byName && !used.has(byName)
          ? byName
          : null;
    const next = candidate ?? makeId();
    used.add(next);
    assigned.set(row.id, next);
  }
  return assigned;
}

export interface SeriesHistoryQuarter {
  quarterNo: number;
  progressValue: number | null;
}

export interface SeriesHistoryYear {
  yearNo: number;
  annualTarget: number | null;
  quarters: SeriesHistoryQuarter[];
}

export interface SeriesHistorySegment {
  recordId: number;
  recordName: string;
  status: string;
  startYear: number;
  endYear: number;
  perfKpiId: number;
  kpiName: string;
  rankingCode: string | null;
  unit: string | null;
  years: SeriesHistoryYear[];
}

export interface SeriesTimelinePoint {
  calendarYear: number;
  yearNo: number;
  recordId: number;
  recordName: string;
  startYear: number;
  perfKpiId: number;
  rankingCode: string | null;
  unit: string | null;
  annualTarget: number | null;
  latestQuarter: number | null;
  latestValue: number | null;
  percentOfTarget: number | null;
  quarters: (number | null)[];
}

export interface SeriesTimeline {
  segments: SeriesHistorySegment[];
  points: SeriesTimelinePoint[];
  hasUnitChange: boolean;
  hasYearOverlap: boolean;
}

/**
 * Build a chronological cross-set timeline across eligible (`active` and
 * `completed`) performance records. Flags unit changes and overlapping
 * Buddhist-era calendar years without silently dropping either record's rows.
 */
export function buildSeriesTimeline(
  rawSegments: SeriesHistorySegment[],
): SeriesTimeline {
  const segments = rawSegments
    .filter((s) => ELIGIBLE_HISTORY_RECORD_STATUSES.has(s.status))
    .slice()
    .sort((a, b) => a.startYear - b.startYear || a.recordId - b.recordId);

  const points: SeriesTimelinePoint[] = [];
  const seenCalendarYears = new Set<number>();
  let hasYearOverlap = false;

  const unitSet = new Set<string>();
  for (const seg of segments) {
    const unitNorm = (seg.unit ?? "").trim().toLowerCase();
    if (unitNorm) unitSet.add(unitNorm);

    for (const yr of seg.years) {
      const calendarYear = seg.startYear + yr.yearNo - 1;
      if (seenCalendarYears.has(calendarYear)) hasYearOverlap = true;
      seenCalendarYears.add(calendarYear);

      const quarters: (number | null)[] = [null, null, null, null];
      let latestQuarter: number | null = null;
      let latestValue: number | null = null;
      for (const q of yr.quarters) {
        if (q.quarterNo >= 1 && q.quarterNo <= 4) {
          quarters[q.quarterNo - 1] = q.progressValue;
          if (q.progressValue != null && (latestQuarter == null || q.quarterNo > latestQuarter)) {
            latestQuarter = q.quarterNo;
            latestValue = q.progressValue;
          }
        }
      }

      const percentOfTarget =
        latestValue != null && yr.annualTarget != null && yr.annualTarget > 0
          ? (latestValue / yr.annualTarget) * 100
          : null;

      points.push({
        calendarYear,
        yearNo: yr.yearNo,
        recordId: seg.recordId,
        recordName: seg.recordName,
        startYear: seg.startYear,
        perfKpiId: seg.perfKpiId,
        rankingCode: seg.rankingCode,
        unit: seg.unit,
        annualTarget: yr.annualTarget,
        latestQuarter,
        latestValue,
        percentOfTarget,
        quarters,
      });
    }
  }

  points.sort((a, b) => a.calendarYear - b.calendarYear || a.startYear - b.startYear || a.recordId - b.recordId);

  return {
    segments,
    points,
    hasUnitChange: unitSet.size > 1,
    hasYearOverlap,
  };
}
