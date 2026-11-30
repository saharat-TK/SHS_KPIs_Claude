import assert from "node:assert/strict";
import test from "node:test";
import {
  canDeleteRecord,
  describeRecordDeletion,
  recordDeleteBlockReason,
} from "../lib/kpi/performanceRecordStatus.ts";

test("an inactive record with nothing recorded can be deleted", () => {
  const record = { status: "inactive", hasRecordedPerformance: false };
  assert.equal(recordDeleteBlockReason(record), null);
  assert.equal(canDeleteRecord(record), true);
  assert.equal(canDeleteRecord({ status: "inactive" }), true);
});

test("active and completed records cannot be deleted", () => {
  for (const status of ["active", "completed"]) {
    for (const hasRecordedPerformance of [false, true]) {
      const record = { status, hasRecordedPerformance };
      assert.equal(recordDeleteBlockReason(record), "Only inactive records can be deleted");
      assert.equal(canDeleteRecord(record), false);
    }
  }
});

test("an inactive record with recorded performance cannot be deleted", () => {
  const record = { status: "inactive", hasRecordedPerformance: true };
  assert.equal(recordDeleteBlockReason(record), "Performance has already been recorded");
  assert.equal(canDeleteRecord(record), false);
});

test("deletion copy names the record and pluralises KPIs", () => {
  assert.match(describeRecordDeletion("FY2026", 1), /"FY2026"\? Its 1 KPI,/);
  assert.match(describeRecordDeletion("FY2026", 3), /Its 3 KPIs,/);
  assert.match(describeRecordDeletion("FY2026", 0), /can't be undone/);
});
