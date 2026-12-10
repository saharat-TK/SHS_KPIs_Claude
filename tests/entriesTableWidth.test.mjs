import assert from "node:assert/strict";
import test from "node:test";

import { fitColumnLayout } from "../app/(app)/kpi-management/data-sources/[dataSourceId]/columnWidths.ts";

// The entries table fills its box: spare width goes to the data columns in
// proportion to their measured width; fixed columns keep theirs.

const layout = (columns, extra = {}) => {
  const base = { period: 94, columns, note: 60, createdAt: 120, actions: 88, ...extra };
  return {
    ...base,
    total: base.period + columns.reduce((s, w) => s + w, 0) + base.note + base.createdAt + base.actions,
  };
};

test("a narrower table is stretched to exactly the box width", () => {
  const before = layout([100, 300]); // total 762
  const after = fitColumnLayout(before, 1162.6);
  assert.equal(after.total, 1162);
  const sum = after.period + after.columns.reduce((s, w) => s + w, 0) + after.note + after.createdAt + after.actions;
  assert.equal(sum, 1162, "the colgroup adds up to the table width");
});

test("spare width is shared in proportion to the measured widths", () => {
  const after = fitColumnLayout(layout([100, 300]), 1162); // 400 spare
  assert.deepEqual(after.columns, [200, 600]);
});

test("period, note, created at and actions keep their widths", () => {
  const before = layout([100, 300]);
  const after = fitColumnLayout(before, 2000);
  for (const key of ["period", "note", "createdAt", "actions"]) {
    assert.equal(after[key], before[key], key);
  }
});

test("rounding leftovers go to the last column", () => {
  const after = fitColumnLayout(layout([100, 100, 100]), 662 + 10); // 10 spare over 3
  assert.deepEqual(after.columns, [103, 103, 104]);
});

test("a table already wider than the box is left alone and scrolls", () => {
  const before = layout([400, 500]);
  assert.equal(fitColumnLayout(before, 800), before);
  assert.equal(fitColumnLayout(before, before.total), before);
});

test("with no data columns the spare width goes to Period and Created at", () => {
  const before = layout([]); // 362
  const after = fitColumnLayout(before, 463); // 101 spare
  assert.equal(after.period, before.period + 50);
  assert.equal(after.createdAt, before.createdAt + 51);
  assert.equal(after.total, 463);
});

test("an unknown box width changes nothing", () => {
  const before = layout([100]);
  assert.equal(fitColumnLayout(before, Number.NaN), before);
});
