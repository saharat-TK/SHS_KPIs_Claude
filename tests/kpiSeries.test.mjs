import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSeriesTimeline,
  isValidSeriesId,
  matchClonedSeriesIds,
  normaliseSeriesId,
  orderSetsParentFirst,
} from "../lib/kpi/series.ts";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

test("isValidSeriesId and normaliseSeriesId validate and lowercase UUIDs", () => {
  assert.equal(isValidSeriesId(UUID_1), true);
  assert.equal(isValidSeriesId(UUID_1.toUpperCase()), true);
  assert.equal(isValidSeriesId("not-a-uuid"), false);
  assert.equal(isValidSeriesId(123), false);

  assert.deepEqual(normaliseSeriesId(null), { ok: true, value: null });
  assert.deepEqual(normaliseSeriesId(undefined), { ok: true, value: null });
  assert.deepEqual(normaliseSeriesId("   "), { ok: true, value: null });
  assert.deepEqual(normaliseSeriesId(`  ${UUID_1.toUpperCase()} `), {
    ok: true,
    value: UUID_1,
  });
  assert.equal(normaliseSeriesId("bad-id").ok, false);
  assert.equal(normaliseSeriesId(42).ok, false);
});

test("orderSetsParentFirst orders clones after parents and survives missing parents or cycles", () => {
  const ordered = orderSetsParentFirst([
    { id: 3, clonedFromSetId: 2 },
    { id: 2, clonedFromSetId: 1 },
    { id: 1, clonedFromSetId: null },
    { id: 4, clonedFromSetId: 99 }, // missing parent
  ]);
  assert.deepEqual(
    ordered.map((s) => s.id),
    [1, 2, 3, 4],
  );

  const cyclic = orderSetsParentFirst([
    { id: 10, clonedFromSetId: 11 },
    { id: 11, clonedFromSetId: 10 },
  ]);
  assert.equal(cyclic.length, 2);
  assert.deepEqual(
    new Set(cyclic.map((s) => s.id)),
    new Set([10, 11]),
  );
});

test("matchClonedSeriesIds prefers catalogCode, avoids ambiguous names, and never reuses claimed IDs", () => {
  let seq = 0;
  const makeId = () => `00000000-0000-4000-8000-00000000000${++seq}`;

  const parentRows = [
    { id: 1, name: "Original Label", catalogCode: "PHB", seriesId: UUID_1 },
    { id: 2, name: "Duplicate Name", catalogCode: null, seriesId: UUID_2 },
    { id: 3, name: "Duplicate Name", catalogCode: null, seriesId: UUID_3 },
    { id: 4, name: "Unique KPI", catalogCode: null, seriesId: "44444444-4444-4444-8444-444444444444" },
  ];
  const childRows = [
    // Renamed, but catalogCode matches parent row 1 -> inherits UUID_1
    { id: 101, name: "Renamed Program", catalogCode: "phb", seriesId: null },
    // Ambiguous duplicate name in parent -> gets fresh UUID
    { id: 102, name: "Duplicate Name", catalogCode: null, seriesId: null },
    // Already claimed in child set -> next match must NOT reuse it
    { id: 103, name: "Other", catalogCode: null, seriesId: "44444444-4444-4444-8444-444444444444" },
    { id: 104, name: "Unique KPI", catalogCode: null, seriesId: null },
  ];

  const assigned = matchClonedSeriesIds(childRows, parentRows, makeId);
  assert.equal(assigned.get(101), UUID_1);
  assert.equal(assigned.get(102), "00000000-0000-4000-8000-000000000001");
  assert.equal(assigned.has(103), false);
  assert.equal(assigned.get(104), "00000000-0000-4000-8000-000000000002");
});

test("buildSeriesTimeline keeps active+completed only, orders by calendar year, and flags unit/overlap", () => {
  const timeline = buildSeriesTimeline([
    {
      recordId: 2,
      recordName: "Set 2569-2573",
      status: "active",
      startYear: 2569,
      endYear: 2573,
      perfKpiId: 20,
      kpiName: "Graduation Rate (renamed)",
      rankingCode: "K2-4",
      unit: "Percent",
      years: [
        {
          yearNo: 1, // 2569 — overlaps with Set 1 year 5
          annualTarget: 90,
          quarters: [
            { quarterNo: 1, progressValue: 45 },
            { quarterNo: 2, progressValue: 72 },
          ],
        },
      ],
    },
    {
      recordId: 3,
      recordName: "Abandoned Record",
      status: "inactive",
      startYear: 2565,
      endYear: 2569,
      perfKpiId: 30,
      kpiName: "Ignored",
      rankingCode: "K9-9",
      unit: "Score",
      years: [{ yearNo: 1, annualTarget: 5, quarters: [{ quarterNo: 4, progressValue: 5 }] }],
    },
    {
      recordId: 1,
      recordName: "Set 2565-2569",
      status: "completed",
      startYear: 2565,
      endYear: 2569,
      perfKpiId: 10,
      kpiName: "Graduation Rate",
      rankingCode: "K1-1",
      unit: "Item",
      years: [
        {
          yearNo: 5, // 2569 — overlaps with Set 2 year 1
          annualTarget: 100,
          quarters: [{ quarterNo: 4, progressValue: 85 }],
        },
        {
          yearNo: 1, // 2565
          annualTarget: 80,
          quarters: [{ quarterNo: 4, progressValue: 80 }],
        },
      ],
    },
  ]);

  // Inactive record excluded.
  assert.deepEqual(
    timeline.segments.map((s) => s.recordId),
    [1, 2],
  );
  assert.equal(timeline.hasUnitChange, true);
  assert.equal(timeline.hasYearOverlap, true);
  assert.deepEqual(
    timeline.points.map((p) => `${p.calendarYear}:${p.rankingCode}:${p.latestValue}:${p.percentOfTarget}`),
    [
      "2565:K1-1:80:100",
      "2569:K1-1:85:85",
      "2569:K2-4:72:80",
    ],
  );
});
