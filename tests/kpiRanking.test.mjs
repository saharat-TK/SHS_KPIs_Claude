import assert from "node:assert/strict";
import test from "node:test";
import {
  buildKpiRankingCode,
  compareKpiRanking,
  extractCategoryNumber,
  findDuplicateRankingKpi,
  kpiTypeRankingPrefix,
  nextRankingNumber,
  normaliseKpiRanking,
  parseRankingNumber,
} from "../lib/kpi/ranking.ts";

const CATEGORIES = [
  { id: "student_success", kpiType: "strategic", label: "1-พัฒนาและบริหารจัดการหลักสูตร", sortOrder: 1 },
  { id: "research_output", kpiType: "strategic", label: "2-งานวิจัยและนวัตกรรม", sortOrder: 2 },
  { id: "en_first", kpiType: "strategic", label: "Student Success", sortOrder: 1 },
  { id: "en_second", kpiType: "strategic", label: "Research Output", sortOrder: 2 },
  { id: "routine_area_1", kpiType: "routine", label: "ด้านที่ 1-การผลิตบัณฑิต", sortOrder: 8 },
  { id: "routine_area_7", kpiType: "routine", label: "ด้านที่ 7-ระบบสารสนเทศเพื่อการตัดสินใจ", sortOrder: 14 },
];

const KPI_TYPES = [
  { id: "strategic", kpiTypeName: "Strategic" },
  { id: "operational", kpiTypeName: "Operational" },
  { id: "routine", kpiTypeName: "Routine" },
  { id: "innovation", kpiTypeName: "Innovation" },
];

test("kpiTypeRankingPrefix maps Strategic/Operational/Routine and falls back for custom types", () => {
  assert.equal(kpiTypeRankingPrefix("strategic", KPI_TYPES), "K");
  assert.equal(kpiTypeRankingPrefix("operational", KPI_TYPES), "O");
  assert.equal(kpiTypeRankingPrefix("operational", KPI_TYPES).charCodeAt(0), 0x4f);
  assert.equal(kpiTypeRankingPrefix("Operational", KPI_TYPES), "O");
  assert.equal(kpiTypeRankingPrefix("routine", KPI_TYPES), "R");
  assert.equal(kpiTypeRankingPrefix("innovation", KPI_TYPES), "I");
  assert.equal(kpiTypeRankingPrefix("custom_unknown"), "C");
});

test("extractCategoryNumber reads leading/embedded Thai numbers and falls back to taxonomy position", () => {
  const strategicCats = CATEGORIES.filter((c) => c.kpiType === "strategic");
  const routineCats = CATEGORIES.filter((c) => c.kpiType === "routine");

  assert.equal(extractCategoryNumber(CATEGORIES[0], strategicCats), 1);
  assert.equal(extractCategoryNumber(CATEGORIES[1], strategicCats), 2);
  // Routine sortOrder is 8..14, but label says ด้านที่ 1 / ด้านที่ 7.
  assert.equal(extractCategoryNumber(CATEGORIES[4], routineCats), 1);
  assert.equal(extractCategoryNumber(CATEGORIES[5], routineCats), 7);

  // English labels with no digits fall back to 1-based sorted position in taxonomy.
  const enOnly = [CATEGORIES[3], CATEGORIES[2]];
  assert.equal(extractCategoryNumber(CATEGORIES[2], enOnly), 1);
  assert.equal(extractCategoryNumber(CATEGORIES[3], enOnly), 2);
});

test("parseRankingNumber accepts blank or positive whole numbers and rejects invalid input", () => {
  assert.deepEqual(parseRankingNumber(null), { ok: true, value: null });
  assert.deepEqual(parseRankingNumber(undefined), { ok: true, value: null });
  assert.deepEqual(parseRankingNumber(""), { ok: true, value: null });
  assert.deepEqual(parseRankingNumber("   "), { ok: true, value: null });
  assert.deepEqual(parseRankingNumber("1"), { ok: true, value: 1 });
  assert.deepEqual(parseRankingNumber(" 12 "), { ok: true, value: 12 });
  assert.deepEqual(parseRankingNumber(3), { ok: true, value: 3 });

  assert.equal(parseRankingNumber("0").ok, false);
  assert.equal(parseRankingNumber(0).ok, false);
  assert.equal(parseRankingNumber("-1").ok, false);
  assert.equal(parseRankingNumber("1.5").ok, false);
  assert.equal(parseRankingNumber(1.5).ok, false);
  assert.equal(parseRankingNumber("abc").ok, false);
});

test("buildKpiRankingCode generates expected K / O / R codes", () => {
  assert.equal(
    buildKpiRankingCode({
      kpiType: "strategic",
      categoryId: "student_success",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    "K1-1",
  );
  assert.equal(
    buildKpiRankingCode({
      kpiType: "operational",
      categoryId: "research_output",
      rankingNumber: 3,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    "O2-3",
  );
  assert.equal(
    buildKpiRankingCode({
      kpiType: "routine",
      routineCategoryId: "routine_area_1",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    "R1-1",
  );
  assert.equal(
    buildKpiRankingCode({
      kpiType: "routine",
      routineCategoryId: "routine_area_7",
      rankingNumber: 4,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    "R7-4",
  );
  assert.equal(
    buildKpiRankingCode({
      kpiType: "strategic",
      categoryId: "",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    null,
  );
});

test("normaliseKpiRanking clears inactive category column and enforces category when numbered", () => {
  // Switching to Routine clears categoryId.
  assert.deepEqual(
    normaliseKpiRanking({
      kpiType: "routine",
      categoryId: "student_success",
      routineCategoryId: "routine_area_1",
      rankingNumber: "2",
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    {
      ok: true,
      value: {
        categoryId: null,
        routineCategoryId: "routine_area_1",
        rankingCode: "R1-2",
        rankingNumber: 2,
      },
    },
  );

  // Switching to Operational clears routineCategoryId.
  assert.deepEqual(
    normaliseKpiRanking({
      kpiType: "operational",
      categoryId: "research_output",
      routineCategoryId: "routine_area_1",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    {
      ok: true,
      value: {
        categoryId: "research_output",
        routineCategoryId: null,
        rankingCode: "O2-1",
        rankingNumber: 1,
      },
    },
  );

  // Blank ranking number returns nulls while preserving active category.
  assert.deepEqual(
    normaliseKpiRanking({
      kpiType: "strategic",
      categoryId: "student_success",
      routineCategoryId: "routine_area_1",
      rankingNumber: "",
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }),
    {
      ok: true,
      value: {
        categoryId: "student_success",
        routineCategoryId: null,
        rankingCode: null,
        rankingNumber: null,
      },
    },
  );

  // Positive ranking number without category fails unless clearIfUncategorised is true.
  assert.equal(
    normaliseKpiRanking({
      kpiType: "strategic",
      categoryId: "",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
    }).ok,
    false,
  );
  assert.deepEqual(
    normaliseKpiRanking({
      kpiType: "strategic",
      categoryId: "",
      rankingNumber: 1,
      categories: CATEGORIES,
      kpiTypes: KPI_TYPES,
      clearIfUncategorised: true,
    }),
    {
      ok: true,
      value: {
        categoryId: null,
        routineCategoryId: null,
        rankingCode: null,
        rankingNumber: null,
      },
    },
  );
});

test("nextRankingNumber and findDuplicateRankingKpi respect scope and exclusion", () => {
  const existing = [
    { id: 1, kpiType: "strategic", categoryId: "student_success", routineCategoryId: null, rankingCode: "K1-1", rankingNumber: 1 },
    { id: 2, kpiType: "strategic", categoryId: "student_success", routineCategoryId: null, rankingCode: "K1-3", rankingNumber: 3 },
    { id: 3, kpiType: "operational", categoryId: "student_success", routineCategoryId: null, rankingCode: "O1-5", rankingNumber: 5 },
    { id: 4, kpiType: "routine", categoryId: null, routineCategoryId: "routine_area_1", rankingCode: "R1-2", rankingNumber: 2 },
  ];

  assert.equal(
    nextRankingNumber(existing, { kpiType: "strategic", categoryId: "student_success" }),
    4,
  );
  assert.equal(
    nextRankingNumber(existing, { kpiType: "strategic", categoryId: "student_success", excludeKpiId: 2 }),
    2,
  );
  assert.equal(
    nextRankingNumber(existing, { kpiType: "routine", routineCategoryId: "routine_area_1" }),
    3,
  );
  assert.equal(
    nextRankingNumber(existing, { kpiType: "routine", routineCategoryId: "routine_area_7" }),
    1,
  );

  assert.equal(findDuplicateRankingKpi(existing, "k1-1")?.id, 1);
  assert.equal(findDuplicateRankingKpi(existing, "K1-1", 1), null);
  assert.equal(findDuplicateRankingKpi(existing, "K1-9"), null);
});

test("compareKpiRanking uses natural alphanumeric order, pins unranked last, and breaks ties by name", () => {
  const rows = [
    { name: "Zeta unranked", rankingCode: null },
    { name: "Routine one", rankingCode: "R1-1" },
    { name: "Alpha unranked", rankingCode: "   " },
    { name: "Ten", rankingCode: "K1-10" },
    { name: "Two B", rankingCode: "K1-2" },
    { name: "Two A", rankingCode: "K1-2" },
    { name: "Blank unranked", rankingCode: "" },
    { name: "Nine", rankingCode: "K1-9" },
    { name: "Operational one", rankingCode: "O1-1" },
    { name: "One", rankingCode: "K1-1" },
    { name: "Cat two", rankingCode: "K2-1" },
  ];

  const asc = [...rows].sort((a, b) => compareKpiRanking(a, b, "asc"));
  assert.deepEqual(
    asc.map((r) => `${r.rankingCode?.trim() || "—"}:${r.name}`),
    [
      "K1-1:One",
      "K1-2:Two A",
      "K1-2:Two B",
      "K1-9:Nine",
      "K1-10:Ten",
      "K2-1:Cat two",
      "O1-1:Operational one",
      "R1-1:Routine one",
      "—:Alpha unranked",
      "—:Blank unranked",
      "—:Zeta unranked",
    ],
  );

  const desc = [...rows].sort((a, b) => compareKpiRanking(a, b, "desc"));
  assert.deepEqual(
    desc.map((r) => `${r.rankingCode?.trim() || "—"}:${r.name}`),
    [
      "R1-1:Routine one",
      "O1-1:Operational one",
      "K2-1:Cat two",
      "K1-10:Ten",
      "K1-9:Nine",
      "K1-2:Two A",
      "K1-2:Two B",
      "K1-1:One",
      "—:Alpha unranked",
      "—:Blank unranked",
      "—:Zeta unranked",
    ],
  );
});
