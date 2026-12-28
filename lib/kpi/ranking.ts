// KPI ranking generator and validator — produces codes like "K1-1", "O2-3",
// and "R1-1" from the selected KPI type, category (or Routine category), and
// user-input ranking number.
//
// No runtime imports: tests load this file directly under node's type-stripping.

/** Column size of library_kpi.ranking_code / perf_kpi.ranking_code. */
export const KPI_RANKING_CODE_MAX = 30;

/** Upper bound for user-input ranking numbers. */
export const KPI_RANKING_NUMBER_MAX = 999999;

export interface RankingCategoryLike {
  id: string;
  kpiType: string;
  label: string;
  sortOrder: number;
}

export interface RankingKpiTypeLike {
  id: string;
  label?: string;
  kpiTypeName?: string;
}

export interface RankingKpiLike {
  id: number;
  kpiType: string;
  categoryId: string | null;
  routineCategoryId?: string | null;
  rankingCode?: string | null;
  rankingNumber?: number | null;
}

/**
 * Single-letter prefix for a KPI type's ranking code:
 *   strategic   -> "K"
 *   operational -> "O"
 *   routine     -> "R"
 * Any custom KPI type falls back to the first ASCII letter of its label/id.
 */
export function kpiTypeRankingPrefix(
  kpiType: string,
  kpiTypes?: RankingKpiTypeLike[],
): string {
  const normalized = kpiType.trim().toLowerCase();
  if (normalized === "strategic") return "K";
  if (normalized === "operational") return "O";
  if (normalized === "routine") return "R";
  const match = kpiTypes?.find((t) => t.id === kpiType);
  const raw = match?.label ?? match?.kpiTypeName ?? kpiType;
  const letter = raw.match(/[A-Za-z]/)?.[0];
  return letter ? letter.toUpperCase() : "K";
}

/**
 * Extract the category number used in the ranking code.
 * Prefers the first positive integer in the category label (so
 * "1-พัฒนาและบริหารจัดการหลักสูตร" -> 1 and "ด้านที่ 1-การผลิตบัณฑิต" -> 1,
 * even when Routine categories have sortOrder 8..14). Falls back to the
 * 1-based position within that taxonomy's list sorted by (sortOrder, id).
 */
export function extractCategoryNumber(
  category: Pick<RankingCategoryLike, "id" | "label" | "sortOrder">,
  taxonomyCategories: Pick<RankingCategoryLike, "id" | "label" | "sortOrder">[],
): number | null {
  const digitMatch = category.label.match(/(\d+)/);
  if (digitMatch) {
    const parsed = Number(digitMatch[1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const sorted = [...taxonomyCategories].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
  );
  const idx = sorted.findIndex((c) => c.id === category.id);
  return idx >= 0 ? idx + 1 : null;
}

/** Validate and parse a user-supplied ranking number (optional positive integer). */
export function parseRankingNumber(
  raw: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, value: null };
    if (!/^\d+$/.test(trimmed)) {
      return { ok: false, error: "Ranking number must be a positive whole number" };
    }
    const n = Number(trimmed);
    if (!Number.isInteger(n) || n < 1 || n > KPI_RANKING_NUMBER_MAX) {
      return { ok: false, error: "Ranking number must be a positive whole number" };
    }
    return { ok: true, value: n };
  }
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 1 || raw > KPI_RANKING_NUMBER_MAX) {
      return { ok: false, error: "Ranking number must be a positive whole number" };
    }
    return { ok: true, value: raw };
  }
  return { ok: false, error: "Ranking number must be a positive whole number" };
}

/**
 * Generate the KPI ranking code (e.g. "K1-1") or return null if the active
 * category or ranking number is missing/invalid.
 */
export function buildKpiRankingCode(input: {
  kpiType: string;
  categoryId?: string | null;
  routineCategoryId?: string | null;
  rankingNumber: number | null | undefined;
  categories: RankingCategoryLike[];
  kpiTypes?: RankingKpiTypeLike[];
}): string | null {
  const { kpiType, rankingNumber, categories, kpiTypes } = input;
  if (rankingNumber == null || !Number.isInteger(rankingNumber) || rankingNumber < 1) {
    return null;
  }
  const taxonomy = kpiType === "routine" ? "routine" : "strategic";
  const activeCategoryId =
    taxonomy === "routine"
      ? (input.routineCategoryId ?? "").trim()
      : (input.categoryId ?? "").trim();
  if (!activeCategoryId) return null;

  const taxonomyCats = categories.filter((c) => c.kpiType === taxonomy);
  const cat = taxonomyCats.find((c) => c.id === activeCategoryId);
  if (!cat) return null;

  const catNum = extractCategoryNumber(cat, taxonomyCats);
  if (catNum == null) return null;

  return `${kpiTypeRankingPrefix(kpiType, kpiTypes)}${catNum}-${rankingNumber}`;
}

/**
 * Normalise the active category column, ranking number, and generated ranking
 * code together. Always clears the inactive category column to null.
 */
export function normaliseKpiRanking(input: {
  kpiType: string;
  categoryId?: string | null;
  routineCategoryId?: string | null;
  rankingNumber?: unknown;
  categories: RankingCategoryLike[];
  kpiTypes?: RankingKpiTypeLike[];
  clearIfUncategorised?: boolean;
}):
  | {
      ok: true;
      value: {
        categoryId: string | null;
        routineCategoryId: string | null;
        rankingCode: string | null;
        rankingNumber: number | null;
      };
    }
  | { ok: false; error: string } {
  const isRoutine = input.kpiType === "routine";
  const nextCategoryId = isRoutine
    ? null
    : typeof input.categoryId === "string"
      ? input.categoryId.trim() || null
      : null;
  const nextRoutineCategoryId = isRoutine
    ? typeof input.routineCategoryId === "string"
      ? input.routineCategoryId.trim() || null
      : null
    : null;

  const parsed = parseRankingNumber(input.rankingNumber);
  if (!parsed.ok) return parsed;

  if (parsed.value == null) {
    return {
      ok: true,
      value: {
        categoryId: nextCategoryId,
        routineCategoryId: nextRoutineCategoryId,
        rankingCode: null,
        rankingNumber: null,
      },
    };
  }

  const code = buildKpiRankingCode({
    kpiType: input.kpiType,
    categoryId: nextCategoryId,
    routineCategoryId: nextRoutineCategoryId,
    rankingNumber: parsed.value,
    categories: input.categories,
    kpiTypes: input.kpiTypes,
  });

  if (!code) {
    if (input.clearIfUncategorised) {
      return {
        ok: true,
        value: {
          categoryId: nextCategoryId,
          routineCategoryId: nextRoutineCategoryId,
          rankingCode: null,
          rankingNumber: null,
        },
      };
    }
    return {
      ok: false,
      error: "Select a category before setting a KPI ranking number",
    };
  }

  if (code.length > KPI_RANKING_CODE_MAX) {
    return { ok: false, error: "KPI ranking code is too long" };
  }

  return {
    ok: true,
    value: {
      categoryId: nextCategoryId,
      routineCategoryId: nextRoutineCategoryId,
      rankingCode: code,
      rankingNumber: parsed.value,
    },
  };
}

/** Suggest the next unused ranking number (max + 1, minimum 1) for a type + category. */
export function nextRankingNumber(
  existingKpis: RankingKpiLike[],
  scope: {
    kpiType: string;
    categoryId?: string | null;
    routineCategoryId?: string | null;
    excludeKpiId?: number | null;
  },
): number {
  const isRoutine = scope.kpiType === "routine";
  const targetCat = isRoutine
    ? (scope.routineCategoryId ?? "").trim()
    : (scope.categoryId ?? "").trim();
  if (!targetCat) return 1;

  let max = 0;
  for (const k of existingKpis) {
    if (scope.excludeKpiId != null && k.id === scope.excludeKpiId) continue;
    if (k.kpiType !== scope.kpiType) continue;
    const kCat = isRoutine
      ? (k.routineCategoryId ?? "").trim()
      : (k.categoryId ?? "").trim();
    if (kCat !== targetCat) continue;
    const n = k.rankingNumber == null ? 0 : Number(k.rankingNumber);
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max + 1;
}

/** Return the first other KPI in the same set using the same ranking code, if any. */
export function findDuplicateRankingKpi<T extends { id: number; rankingCode?: string | null }>(
  existingKpis: T[],
  rankingCode: string,
  excludeKpiId?: number | null,
): T | null {
  const needle = rankingCode.trim().toUpperCase();
  if (!needle) return null;
  return (
    existingKpis.find(
      (k) =>
        (excludeKpiId == null || k.id !== excludeKpiId) &&
        (k.rankingCode ?? "").trim().toUpperCase() === needle,
    ) ?? null
  );
}

/**
 * Natural alphanumeric comparator for KPI ranking codes (e.g. K1-1 < K1-2 <
 * K1-9 < K1-10 < K2-1 < O1-1 < R1-1). Unranked KPIs always sort to the
 * bottom regardless of direction, and ties (including unranked rows) break
 * A–Z by KPI name.
 */
export function compareKpiRanking(
  left: { rankingCode?: string | null; name: string },
  right: { rankingCode?: string | null; name: string },
  dir: "asc" | "desc" = "asc",
): number {
  const leftCode = (left.rankingCode ?? "").trim() || null;
  const rightCode = (right.rankingCode ?? "").trim() || null;

  const byName = () =>
    left.name.localeCompare(right.name, undefined, {
      sensitivity: "base",
      numeric: true,
    });

  if (leftCode == null && rightCode == null) return byName();
  if (leftCode == null) return 1;
  if (rightCode == null) return -1;

  const cmp = leftCode.localeCompare(rightCode, undefined, {
    sensitivity: "base",
    numeric: true,
  });
  if (cmp === 0) return byName();
  return dir === "asc" ? cmp : -cmp;
}
