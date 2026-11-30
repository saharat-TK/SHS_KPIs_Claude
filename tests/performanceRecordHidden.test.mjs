import assert from "node:assert/strict";
import test from "node:test";
import { pickActiveRecord } from "../lib/kpi/dashboard.ts";

const rec = (id, extra = {}) => ({
  id,
  status: "active",
  activatedAt: "2026-01-01 00:00:00",
  openPeriodCount: 0,
  ...extra,
});

test("the dashboard never opens on a hidden record by default", () => {
  const hidden = rec(2, { isHidden: true, openPeriodCount: 4 });
  const visible = rec(1);
  assert.equal(pickActiveRecord([hidden, visible])?.id, 1);
});

test("no default record when every active record is hidden", () => {
  assert.equal(pickActiveRecord([rec(1, { isHidden: true })]), null);
});

test("records without the flag are treated as visible", () => {
  assert.equal(pickActiveRecord([rec(5)])?.id, 5);
  assert.equal(pickActiveRecord([rec(6, { isHidden: false })])?.id, 6);
});
