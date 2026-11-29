import assert from "node:assert/strict";
import test from "node:test";
import {
  KPI_BATCH_DEFAULT_SORT,
  changedBatchRows,
  isBatchRowEdited,
  kpiToBatchRow,
  sortBatchRows,
} from "../lib/kpi/kpiBatchEdit.ts";

const kpi = (over = {}) => ({
  id: 7,
  setId: 1,
  name: "Graduate employment rate",
  description: null,
  categoryId: "student_success",
  routineCategoryId: null,
  edpexTopicId: "7.1",
  edpexAreaId: "7.1ก",
  edpexIndicatorCode: null,
  kpiType: "strategic",
  committeeId: "C01",
  fiveYearTarget: 90,
  unit: "Percent",
  isDraft: false,
  annualTargets: [
    { yearNo: 1, targetValue: 70 },
    { yearNo: 3, targetValue: 80.5 },
    { yearNo: 5, targetValue: 90 },
  ],
  ...over,
});

test("an existing KPI becomes a Batch Add-shaped row, with its id", () => {
  const row = kpiToBatchRow(kpi());
  assert.equal(row.id, 7);
  assert.deepEqual(
    [row.name, row.kpiType, row.categoryId, row.committeeId, row.description],
    ["Graduate employment rate", "strategic", "student_success", "C01", ""],
  );
  assert.deepEqual([row.edpexTopicId, row.edpexAreaId, row.edpexIndicatorCode], ["7.1", "7.1ก", ""]);
  assert.equal(row.unit, "Percent");
  // Targets as text; a missing year is blank.
  assert.deepEqual(
    [row.fiveYearTarget, row.targetY1, row.targetY2, row.targetY3, row.targetY4, row.targetY5],
    ["90", "70", "", "80.5", "", "90"],
  );
});

test("a Routine KPI's category comes from its routine category", () => {
  const row = kpiToBatchRow(
    kpi({ kpiType: "routine", categoryId: "student_success", routineCategoryId: "routine_area_1" }),
  );
  assert.equal(row.categoryId, "routine_area_1");
});

test("a KPI with no targets loaded has blank target cells", () => {
  const row = kpiToBatchRow(kpi({ fiveYearTarget: null, annualTargets: undefined }));
  assert.deepEqual([row.fiveYearTarget, row.targetY1, row.targetY5], ["", "", ""]);
});

test("only rows that differ from how they loaded count as edited", () => {
  const a = kpiToBatchRow(kpi({ id: 1 }));
  const b = kpiToBatchRow(kpi({ id: 2, name: "Second" }));
  const c = kpiToBatchRow(kpi({ id: 3, name: "Third" }));

  const edited = [
    { ...a, name: "Graduate employment rate " }, // a trailing space alone: not an edit
    { ...b, targetY2: "75" },
    { ...c },
  ];
  assert.equal(isBatchRowEdited(a, edited[0]), false);
  assert.equal(isBatchRowEdited(b, edited[1]), true);
  assert.deepEqual(changedBatchRows([a, b, c], edited).map((r) => r.id), [2]);
});

// ── Sorting ─────────────────────────────────────────────────────────────────

const LABELS = {
  kpiType: (id) => ({ strategic: "Strategic", operational: "Operational", routine: "Routine" })[id] ?? id,
  category: (id) => ({ a: "Alpha", b: "Beta" })[id] ?? id,
};
const grid = [
  kpiToBatchRow(kpi({ id: 1, name: "K1-10 Papers", kpiType: "strategic", categoryId: "b" })),
  kpiToBatchRow(kpi({ id: 2, name: "K1-2 Grants", kpiType: "routine", categoryId: null, routineCategoryId: null })),
  kpiToBatchRow(kpi({ id: 3, name: "ร้อยละบัณฑิต", kpiType: "operational", categoryId: "a" })),
  kpiToBatchRow(kpi({ id: 4, name: "Alumni survey", kpiType: "strategic", categoryId: "a" })),
];
const ids = (rows) => rows.map((r) => r.id);

test("the grid starts sorted by name A–Z, numbers and Thai in natural order", () => {
  assert.deepEqual(KPI_BATCH_DEFAULT_SORT, { key: "name", dir: "asc" });
  // K1-2 before K1-10; Latin before Thai.
  assert.deepEqual(ids(sortBatchRows(grid, grid, KPI_BATCH_DEFAULT_SORT, LABELS)), [4, 2, 1, 3]);
  assert.deepEqual(
    ids(sortBatchRows(grid, grid, { key: "name", dir: "desc" }, LABELS)),
    [3, 1, 2, 4],
  );
});

test("type and category sort by label; uncategorised stays last both ways", () => {
  // Operational, Routine, Strategic (ties by name: Alumni before K1-10).
  assert.deepEqual(ids(sortBatchRows(grid, grid, { key: "kpiType", dir: "asc" }, LABELS)), [3, 2, 4, 1]);
  assert.deepEqual(ids(sortBatchRows(grid, grid, { key: "categoryId", dir: "asc" }, LABELS)), [4, 3, 1, 2]);
  assert.deepEqual(ids(sortBatchRows(grid, grid, { key: "categoryId", dir: "desc" }, LABELS)), [1, 4, 3, 2]);
});

test("sorting uses the values as loaded, so an edited row does not move", () => {
  const edited = grid.map((r) => (r.id === 4 ? { ...r, name: "Zzz renamed" } : r));
  assert.deepEqual(ids(sortBatchRows(edited, grid, KPI_BATCH_DEFAULT_SORT, LABELS)), [4, 2, 1, 3]);
  // The rows handed back are the edited ones.
  assert.equal(sortBatchRows(edited, grid, KPI_BATCH_DEFAULT_SORT, LABELS)[0].name, "Zzz renamed");
});
