import assert from "node:assert/strict";
import test from "node:test";
import {
  PREVIOUS_SETS_GROUP,
  allContinuousExpandableKeys,
  buildContinuousColumns,
  buildContinuousDataTable,
  buildContinuousDataTableCsv,
  continuousGroupKey,
  continuousAreaKey,
  continuousIndicatorKey,
} from "../lib/kpi/dataTableContinuous.ts";

const RECORDS = [
  { id: 1, sourceSetId: 1, name: "Set 2565-2569", startYear: 2565, endYear: 2569, status: "completed" },
  { id: 2, sourceSetId: 2, name: "Set 2569-2573", startYear: 2569, endYear: 2573, status: "active" },
  { id: 3, sourceSetId: 3, name: "Ignored Inactive", startYear: 2565, endYear: 2569, status: "inactive" },
];

const CATEGORIES = [
  // Set 1 categories
  { id: "old_research", setId: 1, kpiType: "strategic", label: "Research Output", sortOrder: 1 },
  { id: "old_dropped", setId: 1, kpiType: "strategic", label: "Legacy Strategy", sortOrder: 2 },
  // Set 2 categories (latest reference set)
  { id: "new_research", setId: 2, kpiType: "strategic", label: "Research Output", sortOrder: 1 },
  { id: "new_student", setId: 2, kpiType: "strategic", label: "Student Success", sortOrder: 2 },
];

const KPIS = [
  {
    id: 10,
    recordId: 1,
    seriesId: "s-1",
    name: "Old Ten Name",
    rankingCode: "K1-10",
    kpiType: "strategic",
    categoryId: "old_research",
    unit: "Item",
    edpexTopicId: "7.1",
    edpexAreaId: "7.1ก",
    edpexIndicatorCode: "7.1ก-1",
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "divide_equally",
    annualTargets: [{ yearNo: 1, targetValue: 50 }, { yearNo: 5, targetValue: 100 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 50 }, { yearNo: 5, quarterNo: 4, progressValue: 80 }],
  },
  {
    id: 20,
    recordId: 2,
    seriesId: "s-1",
    name: "New Ten Name",
    rankingCode: "K2-10",
    kpiType: "strategic",
    categoryId: "new_research",
    unit: "Percent",
    edpexTopicId: "7.1",
    edpexAreaId: "7.1ก",
    edpexIndicatorCode: "7.1ก-1",
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "use_annual",
    annualTargets: [{ yearNo: 1, targetValue: 90 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 90 }],
  },
  {
    id: 21,
    recordId: 2,
    seriesId: "s-2",
    name: "Two KPI",
    rankingCode: "K2-2",
    kpiType: "strategic",
    categoryId: "new_student",
    unit: "Percent",
    edpexTopicId: "7.1",
    edpexAreaId: "7.1ก",
    edpexIndicatorCode: "7.1ก-1",
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "use_annual",
    annualTargets: [{ yearNo: 1, targetValue: 100 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 60 }],
  },
  {
    id: 11,
    recordId: 1,
    seriesId: "s-retired-match",
    name: "Retired Matching Cat",
    rankingCode: "K1-5",
    kpiType: "strategic",
    categoryId: "old_research", // matches Set 2 "Research Output"
    unit: "Item",
    edpexTopicId: null,
    edpexAreaId: null,
    edpexIndicatorCode: null,
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "use_annual",
    annualTargets: [{ yearNo: 1, targetValue: 10 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 10 }],
  },
  {
    id: 12,
    recordId: 1,
    seriesId: "s-retired-dropped",
    name: "Retired Dropped Cat",
    rankingCode: "K1-9",
    kpiType: "strategic",
    categoryId: "old_dropped", // no match in Set 2 -> PREVIOUS_SETS_GROUP
    unit: "Score",
    edpexTopicId: null,
    edpexAreaId: null,
    edpexIndicatorCode: null,
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "use_annual",
    annualTargets: [],
    progress: [],
  },
  {
    id: 99,
    recordId: 3, // inactive record — ignored
    seriesId: "s-inactive",
    name: "Should Be Ignored",
    rankingCode: "K1-1",
    kpiType: "strategic",
    categoryId: "new_research",
    unit: "Item",
    thresholdGreen: 100,
    thresholdAmber: 70,
    quarterlyTargetMode: "use_annual",
    annualTargets: [],
    progress: [],
  },
];

const METRICS = [
  {
    id: 100,
    perfKpiId: 10,
    recordId: 1,
    seriesId: "m-1",
    name: "Sub old",
    unit: "Item",
    thresholdGreen: null,
    thresholdAmber: null,
    annualTargets: [{ yearNo: 1, targetValue: 20 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 10 }],
  },
  {
    id: 200,
    perfKpiId: 20,
    recordId: 2,
    seriesId: "m-1",
    name: "Sub new",
    unit: "Item",
    thresholdGreen: null,
    thresholdAmber: null,
    annualTargets: [{ yearNo: 1, targetValue: 30 }],
    progress: [{ yearNo: 1, quarterNo: 4, progressValue: 30 }],
  },
];

const CATALOG = [
  { id: "7.1", name: "Learning", areas: [{ id: "7.1ก", name: "Area A" }] },
];

test("buildContinuousColumns skips inactive records and keeps separate columns for overlapping years", () => {
  const cols = buildContinuousColumns(RECORDS);
  assert.equal(cols.length, 10);
  const y2569 = cols.filter((c) => c.calendarYear === 2569);
  assert.equal(y2569.length, 2);
  assert.equal(y2569[0].isOverlapping, true);
  assert.deepEqual(y2569[0].overlapRecordNames, ["Set 2569-2573"]);
  assert.equal(y2569[0].csvLabel, "2569 (Set 2565-2569)");
  assert.equal(y2569[1].csvLabel, "2569 (Set 2569-2573)");
  assert.equal(cols.find((c) => c.calendarYear === 2565)?.isOverlapping, false);
});

test("SHS All-Sets mode groups by latest set categories, tracks history/names, and places unmatched retired KPIs in previous-sets bucket", () => {
  const table = buildContinuousDataTable({
    records: RECORDS,
    kpis: KPIS,
    metrics: METRICS,
    categories: CATEGORIES,
    quarter: 4,
    activeType: "strategic",
    groupBy: "category",
    activeGroup: "all",
  });

  assert.equal(table.referenceRecord?.id, 2);
  assert.equal(table.totalSeriesCount, 4);
  assert.deepEqual(
    table.shsGroups.map((g) => g.id),
    ["new_research", "new_student", PREVIOUS_SETS_GROUP],
  );

  // "Research Output" contains retired matching KPI (K1-5) + merged latest KPI (K2-10)
  const research = table.shsGroups[0];
  assert.deepEqual(
    research.kpis.map((k) => `${k.rankingCode}:${k.name}`),
    ["K1-5:Retired Matching Cat", "K2-10:New Ten Name"],
  );
  assert.equal(research.kpis[0].isInLatestRecord, false);
  assert.equal(research.kpis[0].activeSpanLabel, "2565–2569");

  const merged = research.kpis[1];
  assert.equal(merged.isInLatestRecord, true);
  assert.deepEqual(merged.priorNames, ["Old Ten Name"]);
  assert.deepEqual(merged.priorRankingCodes, ["K1-10"]);
  assert.equal(merged.history.length, 2);
  assert.equal(merged.hasUnitChange, true);
  assert.equal(merged.subKpis.length, 1);
  assert.equal(merged.subKpis[0].name, "Sub new");

  // Unmatched retired KPI goes to PREVIOUS_SETS_GROUP
  const prev = table.shsGroups[2];
  assert.equal(prev.kpis[0].seriesId, "s-retired-dropped");
  assert.equal(prev.kpis[0].isInLatestRecord, false);
});

test("EdPEx All-Sets mode groups merged series under global Topic -> Area -> Indicator", () => {
  const table = buildContinuousDataTable({
    records: RECORDS,
    kpis: KPIS,
    metrics: METRICS,
    categories: CATEGORIES,
    quarter: 4,
    activeType: "strategic",
    groupBy: "edpex",
    activeGroup: "all",
    edpexCatalog: CATALOG,
  });

  assert.deepEqual(
    table.edpexGroups.map((g) => g.id),
    ["7.1", "__no_edpex"],
  );
  const topic = table.edpexGroups[0];
  assert.equal(topic.areas?.[0].id, "7.1ก");
  assert.deepEqual(
    topic.areas?.[0].indicators[0].kpis.map((k) => k.rankingCode),
    ["K2-2", "K2-10"],
  );
});

test("buildContinuousDataTableCsv emits grouped SHS and EdPEx CSVs without 5-Year Target", () => {
  const shs = buildContinuousDataTable({
    records: RECORDS,
    kpis: KPIS,
    metrics: METRICS,
    categories: CATEGORIES,
    quarter: 4,
    activeType: "strategic",
    groupBy: "category",
    activeGroup: "all",
  });
  const shsCsv = buildContinuousDataTableCsv(shs, {
    groupBy: "category",
    expanded: new Set(allContinuousExpandableKeys(shs, "category")),
  })
    .replace(/^﻿/, "")
    .trimEnd()
    .split("\n");
  assert.ok(shsCsv[0].startsWith("Level,Group,No.,Name,Unit,2565 Value,2565 Target,2565 %"));
  assert.ok(shsCsv[0].includes("2569 (Set 2565-2569) Value"));
  assert.ok(shsCsv[0].includes("2569 (Set 2569-2573) Value"));
  assert.ok(!shsCsv[0].includes("5-Year Target"));
  assert.ok(shsCsv[1].startsWith("Group,Research Output,,Research Output,,"));
  assert.ok(shsCsv[2].startsWith("KPI,Research Output,K1-5,Retired Matching Cat,Item,"));
  assert.ok(shsCsv[3].startsWith("KPI,Research Output,K2-10,New Ten Name,Percent,"));
  assert.ok(shsCsv[4].startsWith("Sub-KPI,Research Output,,Sub new,Item,"));

  const edpex = buildContinuousDataTable({
    records: RECORDS,
    kpis: KPIS,
    metrics: METRICS,
    categories: CATEGORIES,
    quarter: 4,
    activeType: "strategic",
    groupBy: "edpex",
    activeGroup: "all",
    edpexCatalog: CATALOG,
  });
  const edpexCsv = buildContinuousDataTableCsv(edpex, {
    groupBy: "edpex",
    expanded: new Set([
      continuousGroupKey("7.1"),
      continuousAreaKey("7.1ก"),
      continuousIndicatorKey("7.1ก|7.1ก-1"),
    ]),
  })
    .replace(/^﻿/, "")
    .trimEnd()
    .split("\n");
  assert.ok(edpexCsv[0].startsWith("Level,Group,Area,Indicator,No.,Name,Unit,"));
  assert.ok(edpexCsv[1].startsWith("Group,7.1 Learning,"));
  assert.ok(edpexCsv[2].startsWith("Area,7.1 Learning,7.1ก Area A,"));
  assert.ok(edpexCsv[3].startsWith("Indicator,7.1 Learning,7.1ก Area A,7.1ก-1,"));
});
