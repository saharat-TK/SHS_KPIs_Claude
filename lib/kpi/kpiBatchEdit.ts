// Batch Edit: existing library KPIs in the same row shape Batch Add uses, so
// both grids share one set of cell controls and one set of row checks
// (kpiBatchRowError in ./kpiBatch.ts).
//
// No runtime imports beyond sibling modules: tests load this file directly
// under node's type-stripping.
import type { LibraryKpi } from "@/lib/types";
import { categoryTaxonomyForKpiType } from "./categories.ts";
import { emptyKpiBatchRow, KPI_BATCH_COLUMNS, type KpiBatchRow } from "./kpiBatch.ts";

/** A grid row for an existing KPI. */
export interface KpiBatchEditRow extends KpiBatchRow {
  id: number;
}

/** Page size of the Batch Edit grid. */
export const KPI_BATCH_EDIT_PAGE_SIZE = 25;

const text = (v: string | number | null | undefined) => (v == null ? "" : String(v));

/** An existing KPI as an editable row. Its single category is whichever column
 *  its type groups by: routine_category_id for Routine, category_id otherwise. */
export function kpiToBatchRow(kpi: LibraryKpi): KpiBatchEditRow {
  const routine = categoryTaxonomyForKpiType(kpi.kpiType) === "routine";
  const year = (n: number) =>
    text(kpi.annualTargets?.find((t) => t.yearNo === n)?.targetValue);
  return {
    ...emptyKpiBatchRow({
      name: kpi.name,
      kpiType: kpi.kpiType,
      categoryId: text(routine ? kpi.routineCategoryId : kpi.categoryId),
      committeeId: text(kpi.committeeId),
      description: text(kpi.description),
      unit: text(kpi.unit),
      edpexTopicId: text(kpi.edpexTopicId),
      edpexAreaId: text(kpi.edpexAreaId),
      edpexIndicatorCode: text(kpi.edpexIndicatorCode),
      fiveYearTarget: text(kpi.fiveYearTarget),
      targetY1: year(1),
      targetY2: year(2),
      targetY3: year(3),
      targetY4: year(4),
      targetY5: year(5),
    }),
    id: kpi.id,
  };
}

/** Whether a row differs from how it loaded. Text is compared trimmed, so a
 *  stray space alone is not an edit. */
export function isBatchRowEdited(original: KpiBatchRow, edited: KpiBatchRow): boolean {
  return KPI_BATCH_COLUMNS.some(
    ({ key }) => original[key].trim() !== edited[key].trim(),
  );
}

/** The rows that changed, in grid order — the only ones Save sends. */
export function changedBatchRows(
  originals: KpiBatchEditRow[],
  edited: KpiBatchEditRow[],
): KpiBatchEditRow[] {
  const byId = new Map(originals.map((r) => [r.id, r]));
  return edited.filter((row) => {
    const original = byId.get(row.id);
    return original ? isBatchRowEdited(original, row) : false;
  });
}

/** Columns the Batch Edit grid sorts by. */
export type KpiBatchSortKey = "name" | "kpiType" | "categoryId";
export interface KpiBatchSort {
  key: KpiBatchSortKey;
  dir: "asc" | "desc";
}
export const KPI_BATCH_DEFAULT_SORT: KpiBatchSort = { key: "name", dir: "asc" };

// English rules first, so A–Z starts at A (KPI names lead with Latin codes such
// as K1-4); Thai names follow, in Thai order.
const collator = new Intl.Collator(["en", "th"], { numeric: true, sensitivity: "base" });

/** Rows ordered by their values as loaded — not as edited, so a row never moves
 *  while it is being typed in (the filters work the same way). Type and
 *  category sort by label; an uncategorised row comes last either way. Ties
 *  fall back to the name, then the id. Numbered names sort naturally ("K1-2"
 *  before "K1-10"), and Thai names come after Latin ones. */
export function sortBatchRows<R extends KpiBatchEditRow>(
  rows: R[],
  originals: KpiBatchEditRow[],
  sort: KpiBatchSort,
  labels: { kpiType: (id: string) => string; category: (id: string) => string },
): R[] {
  const byId = new Map(originals.map((r) => [r.id, r]));
  const loaded = (row: R) => byId.get(row.id) ?? row;
  const value = (row: KpiBatchRow) =>
    sort.key === "name"
      ? row.name.trim()
      : sort.key === "kpiType"
        ? labels.kpiType(row.kpiType)
        : row.categoryId
          ? labels.category(row.categoryId)
          : "";
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const oa = loaded(a);
    const ob = loaded(b);
    const va = value(oa);
    const vb = value(ob);
    // Blank (uncategorised) last, whatever the direction.
    if (!va !== !vb) return va ? -1 : 1;
    return (
      sign * collator.compare(va, vb) ||
      collator.compare(oa.name.trim(), ob.name.trim()) ||
      a.id - b.id
    );
  });
}
