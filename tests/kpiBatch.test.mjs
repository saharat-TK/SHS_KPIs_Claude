import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  buildKpiTemplateCsv,
  checkKpiBatch,
  isKpiTemplateExample,
  kpiBatchRowFromCells,
  kpiTemplateExampleRows,
  emptyKpiBatchRow,
  kpiBatchRowError,
  normalizeKpiBatchRow,
  parseKpiPaste,
  readKpiTemplateCsv,
  toKpiCreateInput,
  kpiBatchColumnLabel,
  parseKpiTarget,
  kpiBatchTargetIssues,
  setKpiBatchTarget,
  sanitizeKpiTargetInput,
  formatKpiTargetDisplay,
  KPI_BATCH_COLUMNS,
} from "../lib/kpi/kpiBatch.ts";

const LOOKUPS = {
  kpiTypes: [
    { id: "strategic", label: "Strategic" },
    { id: "operational", label: "Operational" },
    { id: "routine", label: "Routine" },
  ],
  categories: [
    { id: "student_success", kpiType: "strategic", label: "Student Success" },
    { id: "research_output", kpiType: "strategic", label: "Research Output" },
    { id: "routine_area_1", kpiType: "routine", label: "ด้านที่ 1-การผลิตบัณฑิต" },
    // Same label in both taxonomies: resolution must prefer the row's own.
    { id: "routine_research", kpiType: "routine", label: "Research Output" },
  ],
  committees: [
    { id: "C01", name: "Academic Affairs" },
    { id: "C02", name: "Research" },
  ],
  units: ["Item", "Percent", "Ratio"],
  edpex: [
    {
      id: "7.1",
      name: "ผลลัพธ์ด้านการเรียนรู้ของผู้เรียนและด้านกระบวนการ",
      areas: [
        { id: "7.1ก", topicId: "7.1", code: "ก", name: "ผลลัพธ์ด้านการเรียนรู้ของผู้เรียน", sortOrder: 1 },
        { id: "7.1ข", topicId: "7.1", code: "ข", name: "ผลลัพธ์ด้านประสิทธิผลของกระบวนการทำงาน", sortOrder: 2 },
      ],
    },
    {
      id: "7.2",
      name: "ผลลัพธ์ด้านลูกค้า",
      areas: [
        { id: "7.2ก", topicId: "7.2", code: "ก", name: "ผลลัพธ์ด้านการมุ่งเน้นผู้เรียนและลูกค้ากลุ่มอื่น", sortOrder: 3 },
      ],
    },
  ],
};

/** The six target fields, all blank. */
const NO_TARGETS = {
  fiveYearTarget: "",
  targetY1: "",
  targetY2: "",
  targetY3: "",
  targetY4: "",
  targetY5: "",
};

/** A valid row: the 5-year target is required and Y5 must equal it. */
const row = (over = {}) =>
  emptyKpiBatchRow({
    name: "Graduate employment rate",
    kpiType: "strategic",
    fiveYearTarget: "90",
    targetY5: "90",
    ...over,
  });

test("a complete row has no error", () => {
  assert.equal(
    kpiBatchRowError(row({ categoryId: "student_success", committeeId: "C01" }), LOOKUPS),
    null,
  );
});

test("name, type and committee are validated", () => {
  assert.match(kpiBatchRowError(row({ name: " a " }), LOOKUPS), /at least 2/);
  assert.match(kpiBatchRowError(row({ kpiType: "" }), LOOKUPS), /Choose a KPI type/);
  assert.match(kpiBatchRowError(row({ kpiType: "bogus" }), LOOKUPS), /Unknown KPI type "bogus"/);
  assert.match(kpiBatchRowError(row({ committeeId: "C99" }), LOOKUPS), /Unknown committee/);
  assert.match(kpiBatchRowError(row({ categoryId: "nope" }), LOOKUPS), /Unknown category/);
});

test("a category must belong to the taxonomy of the row's type", () => {
  // Operational uses the Strategic taxonomy.
  assert.equal(kpiBatchRowError(row({ kpiType: "operational", categoryId: "student_success" }), LOOKUPS), null);
  assert.match(
    kpiBatchRowError(row({ kpiType: "routine", categoryId: "student_success" }), LOOKUPS),
    /not a Routine category/,
  );
  assert.match(
    kpiBatchRowError(row({ kpiType: "strategic", categoryId: "routine_area_1" }), LOOKUPS),
    /not a Strategic category/,
  );
});

test("Routine rows store their category as routineCategoryId", () => {
  const routine = toKpiCreateInput(row({ kpiType: "routine", categoryId: "routine_area_1" }));
  assert.equal(routine.categoryId, null);
  assert.equal(routine.routineCategoryId, "routine_area_1");

  const strategic = toKpiCreateInput(row({ categoryId: "student_success", description: "  " }));
  assert.equal(strategic.categoryId, "student_success");
  assert.equal(strategic.routineCategoryId, null);
  assert.equal(strategic.description, null);
  assert.equal(strategic.weight, 100);
  assert.equal(strategic.unit, "Item");
});

test("checkKpiBatch ignores blank rows and flags duplicates without blocking", () => {
  const result = checkKpiBatch(
    [
      row({ name: "Placement rate" }),
      emptyKpiBatchRow({ kpiType: "strategic", committeeId: "C01" }), // pre-filled only
      row({ name: "placement   RATE" }),
      row({ name: "Existing KPI" }),
      row({ name: "x" }),
    ],
    LOOKUPS,
    ["existing kpi"],
  );
  assert.deepEqual(
    result.rows.map((r) => [r.blank, r.duplicate, r.error !== null]),
    [
      [false, true, false],
      [true, false, false],
      [false, true, false],
      [false, true, false],
      [false, false, true],
    ],
  );
  assert.equal(result.readyCount, 3);
  assert.equal(result.errorCount, 1);
  assert.equal(result.duplicateCount, 3);
});

test("pasted Excel rows resolve labels and fall back to defaults", () => {
  const text =
    "Name\tType\tCategory\tCommittee\tDescription\r\n" +
    "Employment rate\tstrategic\tstudent success\tacademic affairs\tWithin 1 year\r\n" +
    "Papers published\tRoutine\tResearch Output\t\t\r\n" +
    "\"Multi\nline\"\r\n" +
    "\t\t\t\t\r\n";
  const rows = parseKpiPaste(text, LOOKUPS, { kpiType: "operational", committeeId: "C02" });
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    name: "Employment rate",
    kpiType: "strategic",
    categoryId: "student_success",
    committeeId: "C01",
    description: "Within 1 year",
    unit: "",
    edpexTopicId: "",
    edpexAreaId: "",
    edpexIndicatorCode: "",
    ...NO_TARGETS,
  });
  // Same label in both taxonomies → the Routine one, matching the row's type.
  assert.equal(rows[1].categoryId, "routine_research");
  assert.equal(rows[1].committeeId, "C02");
  // A name-only paste takes the default type.
  assert.equal(rows[2].name, "Multi\nline");
  assert.equal(rows[2].kpiType, "operational");
});

test("unknown text is kept so the grid can show it as an error", () => {
  const [pasted] = parseKpiPaste("Something\tKPI-ish\tNo such cat", LOOKUPS);
  assert.equal(pasted.kpiType, "KPI-ish");
  assert.equal(pasted.categoryId, "No such cat");
  assert.match(kpiBatchRowError(pasted, LOOKUPS), /Unknown KPI type/);
});

test("the CSV template round-trips, with columns matched by header", () => {
  const template = buildKpiTemplateCsv(LOOKUPS);
  assert.deepEqual(readKpiTemplateCsv(template, LOOKUPS), []);

  const filled =
    template.trimEnd() +
    "\nGraduate count,Routine,ด้านที่ 1-การผลิตบัณฑิต,C02,\"Counts, by year\"\n,,,,\n";
  assert.deepEqual(readKpiTemplateCsv(filled, LOOKUPS), [
    {
      name: "Graduate count",
      kpiType: "routine",
      categoryId: "routine_area_1",
      committeeId: "C02",
      description: "Counts, by year",
      unit: "",
      edpexTopicId: "",
      edpexAreaId: "",
      edpexIndicatorCode: "",
      ...NO_TARGETS,
    },
  ]);

  const reordered = "Description,KPI Name\nnotes,Retention rate\n";
  assert.deepEqual(readKpiTemplateCsv(reordered, LOOKUPS, { kpiType: "strategic" }), [
    emptyKpiBatchRow({ name: "Retention rate", kpiType: "strategic", description: "notes" }),
  ]);

  assert.throws(() => readKpiTemplateCsv("Type\nstrategic\n", LOOKUPS), /"Name" column/);
  assert.throws(() => readKpiTemplateCsv("", LOOKUPS), /empty/);
});

test("normalizeKpiBatchRow coerces a JSON body to strings", () => {
  assert.deepEqual(normalizeKpiBatchRow({ name: "A KPI", kpiType: null, committeeId: 7 }), {
    name: "A KPI",
    kpiType: "",
    categoryId: "",
    committeeId: "7",
    description: "",
    unit: "",
    edpexTopicId: "",
    edpexAreaId: "",
    edpexIndicatorCode: "",
    ...NO_TARGETS,
  });
  assert.deepEqual(normalizeKpiBatchRow(null), emptyKpiBatchRow());
});

// ── EdPEx topic / area ───────────────────────────────────────────────────────

test("the EdPEx area must belong to the EdPEx topic", () => {
  assert.equal(kpiBatchRowError(row({ edpexTopicId: "7.1", edpexAreaId: "7.1ข" }), LOOKUPS), null);
  assert.equal(kpiBatchRowError(row({ edpexTopicId: "7.2" }), LOOKUPS), null);
  assert.match(
    kpiBatchRowError(row({ edpexTopicId: "7.2", edpexAreaId: "7.1ข" }), LOOKUPS),
    /7\.1ข is not part of topic 7\.2/,
  );
  assert.match(kpiBatchRowError(row({ edpexTopicId: "7.9" }), LOOKUPS), /Unknown EdPEx topic/);
  assert.match(kpiBatchRowError(row({ edpexAreaId: "7.1ง" }), LOOKUPS), /Unknown EdPEx area/);
});

test("an EdPEx area given alone fills in its topic on create", () => {
  const input = toKpiCreateInput(row({ edpexAreaId: "7.2ก" }), LOOKUPS);
  assert.equal(input.edpexTopicId, "7.2");
  assert.equal(input.edpexAreaId, "7.2ก");
  const none = toKpiCreateInput(row(), LOOKUPS);
  assert.equal(none.edpexTopicId, null);
  assert.equal(none.edpexAreaId, null);
});

test("EdPEx is optional and filling it does not make a row touched", () => {
  assert.equal(
    checkKpiBatch([emptyKpiBatchRow({ edpexTopicId: "7.1", edpexAreaId: "7.1ก" })], LOOKUPS).rows[0]
      .blank,
    true,
  );
});

test("pasted EdPEx cells resolve by code, bare letter or name", () => {
  const rows = parseKpiPaste(
    "A KPI\tstrategic\t\t\t\t7.1\tข\n" +
      "B KPI\tstrategic\t\t\t\tผลลัพธ์ด้านลูกค้า\t7.2 ก.\n" +
      "C KPI\tstrategic\t\t\t\t\t7.1ก\n" +
      "D KPI\tstrategic\t\t\t\t7.2\tค\n",
    LOOKUPS,
  );
  assert.deepEqual(
    rows.map((r) => [r.edpexTopicId, r.edpexAreaId]),
    [
      ["7.1", "7.1ข"],
      ["7.2", "7.2ก"],
      ["7.1", "7.1ก"], // topic filled in from the area
      ["7.2", "ค"], // no such area in 7.2: kept verbatim and flagged
    ],
  );
  assert.match(kpiBatchRowError(rows[3], LOOKUPS), /Unknown EdPEx area "ค"/);
});

test("the template explains every column and lists the allowed values", () => {
  const template = buildKpiTemplateCsv(LOOKUPS, "Set 2567");
  assert.ok(template.startsWith("\uFEFF# SHS Batch Add KPIs template — Set 2567"));
  for (const expected of [
    "Lines starting with # are instructions",
    "Name — required",
    "strategic = Strategic",
    "For Strategic / Operational KPIs:",
    "routine_area_1 = ด้านที่ 1-การผลิตบัณฑิต",
    "C01 = Academic Affairs",
    "EdPEx Topic — optional",
    "7.1 = ผลลัพธ์ด้านการเรียนรู้ของผู้เรียนและด้านกระบวนการ",
    "Topic 7.2:",
    "7.2ก = ผลลัพธ์ด้านการมุ่งเน้นผู้เรียนและลูกค้ากลุ่มอื่น",
    "EdPEx Indicator — optional",
    "Unit — optional, Item when blank",
    "Description — optional. Free text (not shown in the grid",
    "Name starts with [Example] are completed examples",
    "They are skipped on upload",
  ]) {
    assert.ok(template.includes(expected), `template should mention ${expected}`);
  }
  // Instructions, then the header, then only [Example] rows — so the file
  // reads back empty…
  const lines = template.replace(/^\uFEFF/, "").trimEnd().split("\n");
  const headerAt = lines.indexOf(
    "Name,Type,Category,Committee,Description,EdPEx Topic,EdPEx Area,EdPEx Indicator," +
      "5-Year Target,Target Y1,Target Y2,Target Y3,Target Y4,Target Y5,Unit",
  );
  assert.ok(headerAt > 0);
  assert.ok(lines.slice(0, headerAt).every((l) => l.startsWith("#") || l.startsWith('"#')));
  assert.ok(lines.slice(headerAt + 1).every((l) => l.startsWith("[Example]")));
  assert.deepEqual(readKpiTemplateCsv(template, LOOKUPS), []);

  // …and fills in as downloaded.
  const filled = template + "Graduate count,Routine,,C02,,7.1,ข\n";
  assert.deepEqual(readKpiTemplateCsv(filled, LOOKUPS), [
    {
      name: "Graduate count",
      kpiType: "routine",
      categoryId: "",
      committeeId: "C02",
      description: "",
      unit: "",
      edpexTopicId: "7.1",
      edpexAreaId: "7.1ข",
      edpexIndicatorCode: "",
      ...NO_TARGETS,
    },
  ]);
});

test("template headers match loosely, and a pre-EdPEx file still imports", () => {
  const aliases = "kpi name,EdPEx-area,edpex_topic\nRetention,7.1ก,\n";
  assert.deepEqual(
    readKpiTemplateCsv(aliases, LOOKUPS).map((r) => [r.name, r.edpexTopicId, r.edpexAreaId]),
    [["Retention", "7.1", "7.1ก"]],
  );
  const old = "Name,Type,Category,Committee,Description\nOld KPI,strategic,,,notes\n";
  const [imported] = readKpiTemplateCsv(old, LOOKUPS);
  assert.equal(imported.description, "notes");
  assert.equal(imported.edpexTopicId, "");
});

// ── EdPEx indicator code ────────────────────────────────────────────────────

test("the EdPEx indicator code must start with the row's area", () => {
  assert.equal(
    kpiBatchRowError(row({ edpexAreaId: "7.1ข", edpexIndicatorCode: "7.1ข-4" }), LOOKUPS),
    null,
  );
  // No area: any code is accepted.
  assert.equal(kpiBatchRowError(row({ edpexIndicatorCode: "7.5ก-2-3" }), LOOKUPS), null);
  assert.match(
    kpiBatchRowError(row({ edpexAreaId: "7.1ข", edpexIndicatorCode: "7.2ก-1" }), LOOKUPS),
    /must start with its EdPEx area 7\.1ข/,
  );
});

test("the indicator code is written trimmed, and blank becomes null", () => {
  const input = toKpiCreateInput(row({ edpexAreaId: "7.1ข", edpexIndicatorCode: " 7.1ข-4 " }), LOOKUPS);
  assert.equal(input.edpexIndicatorCode, "7.1ข-4");
  assert.equal(toKpiCreateInput(row(), LOOKUPS).edpexIndicatorCode, null);
});

test("typing an indicator code makes a row touched", () => {
  assert.equal(
    checkKpiBatch([emptyKpiBatchRow({ edpexIndicatorCode: "7.1ข-4" })], LOOKUPS).rows[0].blank,
    false,
  );
});

test("the indicator code is the last pasted / CSV column, and older files still import", () => {
  const [pasted] = parseKpiPaste("A KPI\tstrategic\t\t\t\t7.1\tข\t 7.1ข-4 ", LOOKUPS);
  assert.equal(pasted.edpexIndicatorCode, "7.1ข-4");

  const template = buildKpiTemplateCsv(LOOKUPS);
  const [filled] = readKpiTemplateCsv(template + "Graduate count,strategic,,,,,7.1ข,7.1ข-4\n", LOOKUPS);
  assert.deepEqual(
    [filled.edpexTopicId, filled.edpexAreaId, filled.edpexIndicatorCode],
    ["7.1", "7.1ข", "7.1ข-4"],
  );

  const aliased = "Name,edpex_indicator_code,EdPEx Code\nX KPI,7.1ก-2,\n";
  assert.equal(readKpiTemplateCsv(aliased, LOOKUPS)[0].edpexIndicatorCode, "7.1ก-2");

  const preIndicator =
    "Name,Type,Category,Committee,Description,EdPEx Topic,EdPEx Area\nOld KPI,strategic,,,,7.1,ก\n";
  const [old] = readKpiTemplateCsv(preIndicator, LOOKUPS);
  assert.equal(old.edpexAreaId, "7.1ก");
  assert.equal(old.edpexIndicatorCode, "");
});

test("the template carries completed example rows that are valid but never imported", () => {
  const examples = kpiTemplateExampleRows(LOOKUPS);
  assert.equal(examples.length, 3);
  assert.deepEqual(
    examples.map((r) => r[1]),
    ["Strategic", "Operational", "Routine"],
  );
  // Each example's category belongs to its own type's taxonomy.
  assert.equal(examples[0][2], "Student Success");
  assert.equal(examples[2][2], "ด้านที่ 1-การผลิตบัณฑิต");
  // The first shows the optional EdPEx columns filled in.
  assert.deepEqual(examples[0].slice(5, 8), ["7.1", "7.1ก", "7.1ก-1"]);
  // Targets: every example has a 5-Year Target with Y5 equal to it; the last
  // leaves Y1–Y4 blank, which is allowed.
  assert.deepEqual(examples[0].slice(8, 14), ["90", "70", "75", "80", "85", "90"]);
  assert.deepEqual(examples[2].slice(8, 14), ["12", "", "", "", "", "12"]);
  // Then a unit from the admin list.
  assert.deepEqual(examples.map((r) => r[14]), ["Percent", "Item", "Item"]);

  // Read as ordinary cells, every example is a row with no error…
  for (const cells of examples) {
    const row = kpiBatchRowFromCells(
      [cells[0].replace("[Example] ", ""), ...cells.slice(1)],
      LOOKUPS,
    );
    assert.equal(kpiBatchRowError(row, LOOKUPS), null, cells[0]);
  }

  // …but the marker keeps them out of an upload and a paste.
  const template = buildKpiTemplateCsv(LOOKUPS);
  assert.deepEqual(readKpiTemplateCsv(template, LOOKUPS), []);
  const kept = readKpiTemplateCsv(template + "Real KPI,Strategic\n", LOOKUPS);
  assert.deepEqual(kept.map((r) => r.name), ["Real KPI"]);
  assert.deepEqual(parseKpiPaste(examples.map((r) => r.join("\t")).join("\n"), LOOKUPS), []);
  assert.equal(isKpiTemplateExample("  [example] lower case"), true);
  assert.equal(isKpiTemplateExample("Example without brackets"), false);
});

// ── Targets ─────────────────────────────────────────────────────────────────

test("targets are optional numbers; thousands separators are allowed", () => {
  assert.equal(parseKpiTarget(""), null);
  assert.equal(parseKpiTarget("  "), null);
  assert.equal(parseKpiTarget("90"), 90);
  assert.equal(parseKpiTarget(" 1,250.5 "), 1250.5);
  assert.equal(parseKpiTarget(".5"), 0.5);
  assert.ok(Number.isNaN(parseKpiTarget("90%")));
  assert.ok(Number.isNaN(parseKpiTarget("abc")));
  assert.equal(kpiBatchRowError(row(), LOOKUPS), null);
});

test("a target that is not a number, or negative, is an error", () => {
  assert.match(kpiBatchRowError(row({ fiveYearTarget: "lots" }), LOOKUPS), /5-Year Target must be a number/);
  assert.match(kpiBatchRowError(row({ targetY2: "x" }), LOOKUPS), /Year 2 target must be a number/);
  assert.match(kpiBatchRowError(row({ fiveYearTarget: "-1" }), LOOKUPS), /cannot be negative/);
  assert.match(kpiBatchRowError(row({ targetY3: "-5" }), LOOKUPS), /Year 3 target cannot be negative/);
});

test("each year's target must not exceed the 5-year target (the editor's cap rule)", () => {
  assert.equal(
    kpiBatchRowError(row({ fiveYearTarget: "90", targetY1: "70", targetY5: "90" }), LOOKUPS),
    null,
  );
  assert.match(
    kpiBatchRowError(row({ fiveYearTarget: "90", targetY1: "95" }), LOOKUPS),
    /Year 1 target \(95\) must not exceed the 5-year target \(90\)/,
  );
});

test("the 5-year target is required, and Y5 must equal it", () => {
  assert.match(
    kpiBatchRowError(row({ fiveYearTarget: "", targetY5: "" }), LOOKUPS),
    /Each KPI needs a 5-Year Target/,
  );
  // A Y5 alone does not stand in for the 5-year target.
  assert.match(kpiBatchRowError(row({ fiveYearTarget: "" }), LOOKUPS), /needs a 5-Year Target/);
  assert.match(
    kpiBatchRowError(row({ targetY5: "80" }), LOOKUPS),
    /Year 5 target must equal the 5-Year Target \(90\)/,
  );
  assert.match(kpiBatchRowError(row({ targetY5: "" }), LOOKUPS), /Year 5 target must equal/);
  // Equal as numbers, not as text.
  assert.equal(kpiBatchRowError(row({ fiveYearTarget: "1,000", targetY5: "1000.0" }), LOOKUPS), null);
  // Y1–Y4 stay optional.
  assert.equal(kpiBatchRowError(row({ targetY2: "40" }), LOOKUPS), null);
});

test("kpiBatchTargetIssues marks every offending cell, not just the first", () => {
  assert.deepEqual(kpiBatchTargetIssues(row({ targetY1: "95", targetY3: "99", targetY5: "80" })), {
    targetY1: "Year 1 target (95) must not exceed the 5-year target (90)",
    targetY3: "Year 3 target (99) must not exceed the 5-year target (90)",
    targetY5: "Year 5 target must equal the 5-Year Target (90)",
  });
  assert.deepEqual(kpiBatchTargetIssues(row()), {});
  // Without a usable 5-year target only it is flagged; years can't be compared.
  assert.deepEqual(kpiBatchTargetIssues(row({ fiveYearTarget: "x", targetY1: "500" })), {
    fiveYearTarget: "5-Year Target must be a number",
  });
});

test("typing the 5-year target or Y5 fills the other", () => {
  const base = emptyKpiBatchRow({ name: "X", kpiType: "strategic" });
  const a = setKpiBatchTarget(base, "fiveYearTarget", "50");
  assert.deepEqual([a.fiveYearTarget, a.targetY5], ["50", "50"]);
  const b = setKpiBatchTarget(a, "targetY5", "60");
  assert.deepEqual([b.fiveYearTarget, b.targetY5], ["60", "60"]);
  // Clearing one clears both; other years are untouched.
  const c = setKpiBatchTarget({ ...b, targetY2: "7" }, "fiveYearTarget", "");
  assert.deepEqual([c.fiveYearTarget, c.targetY5, c.targetY2], ["", "", "7"]);
  const d = setKpiBatchTarget(b, "targetY3", "5");
  assert.deepEqual([d.fiveYearTarget, d.targetY3, d.targetY5], ["60", "5", "60"]);
  // It does not mutate its input.
  assert.equal(base.fiveYearTarget, "");
});

test("toKpiCreateInput writes the 5-year target and only the filled years", () => {
  const input = toKpiCreateInput(
    row({ fiveYearTarget: "90", targetY1: "70", targetY3: "1,80" }),
    LOOKUPS,
  );
  assert.equal(input.fiveYearTarget, 90);
  assert.deepEqual(input.annualTargets, [
    { yearNo: 1, targetValue: 70 },
    { yearNo: 3, targetValue: 180 },
    { yearNo: 5, targetValue: 90 },
  ]);
  const blank = toKpiCreateInput(row({ fiveYearTarget: "", targetY5: "" }), LOOKUPS);
  assert.equal(blank.fiveYearTarget, null);
  assert.deepEqual(blank.annualTargets, []);
});

test("typing a target makes a row touched", () => {
  assert.equal(checkKpiBatch([emptyKpiBatchRow({ targetY4: "3" })], LOOKUPS).rows[0].blank, false);
});

test("targets are the last pasted columns: 5-year, then Y1–Y5", () => {
  const [pasted] = parseKpiPaste(
    "A KPI\tstrategic\t\t\t\t\t\t\t90\t70\t75\t80\t85\t90",
    LOOKUPS,
  );
  assert.deepEqual(
    [pasted.fiveYearTarget, pasted.targetY1, pasted.targetY5],
    ["90", "70", "90"],
  );
  // A paste from before the target columns still lines up.
  const [old] = parseKpiPaste("B KPI\tstrategic", LOOKUPS);
  assert.equal(old.fiveYearTarget, "");
});

test("target headers carry the B.E. year, and either form imports", () => {
  const y1 = KPI_BATCH_COLUMNS.find((c) => c.key === "targetY1");
  assert.equal(kpiBatchColumnLabel(y1, 2565), "Target Y1 (2565)");
  assert.equal(kpiBatchColumnLabel(y1), "Target Y1");
  const name = KPI_BATCH_COLUMNS[0];
  assert.equal(kpiBatchColumnLabel(name, 2565), "Name");

  const template = buildKpiTemplateCsv(LOOKUPS, "Set", 2565);
  assert.ok(template.includes("Target Y1 (2565),Target Y2 (2566),Target Y3 (2567),Target Y4 (2568),Target Y5 (2569)"));
  assert.ok(template.includes("5-Year Target — required"));
  assert.ok(template.includes("Target Y5 must equal the 5-Year Target"));
  const [filled] = readKpiTemplateCsv(
    template + "Grad rate,Strategic,,,,,,,90,70,,,,90\n",
    LOOKUPS,
  );
  assert.deepEqual(
    [filled.fiveYearTarget, filled.targetY1, filled.targetY2, filled.targetY5],
    ["90", "70", "", "90"],
  );

  const aliased = "Name,5-Yr,Y1,Year 2\nX,10,2,4\n";
  const [x] = readKpiTemplateCsv(aliased, LOOKUPS);
  assert.deepEqual([x.fiveYearTarget, x.targetY1, x.targetY2], ["10", "2", "4"]);
});

test("bulk and single create store the annual targets in the same transaction", () => {
  for (const file of ["../app/api/library-kpis/bulk/route.ts", "../app/api/library-kpis/route.ts"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    const post = src.slice(src.indexOf("export async function POST"));
    assert.match(post, /INSERT INTO library_kpi_annual_target/, file);
    assert.ok(
      post.indexOf("library_kpi_annual_target") < post.indexOf("conn.commit()"),
      `${file}: targets are written before commit`,
    );
  }
  const single = readFileSync(new URL("../app/api/library-kpis/route.ts", import.meta.url), "utf8");
  assert.match(single, /validateAnnualTargets\(fiveYearTarget, annualTargets\)/);
});

// ── Unit and number-only targets ────────────────────────────────────────────

test("the unit defaults to Item and must be an admin unit", () => {
  assert.equal(toKpiCreateInput(row()).unit, "Item");
  assert.equal(toKpiCreateInput(row({ unit: "Percent" })).unit, "Percent");
  assert.equal(kpiBatchRowError(row({ unit: "percent" }), LOOKUPS), null);
  assert.equal(kpiBatchRowError(row({ unit: "Furlongs" }), LOOKUPS), 'Unknown unit "Furlongs"');
  // Without a unit list (an older caller), the unit is not checked.
  const { units, ...noUnits } = LOOKUPS;
  assert.ok(units.length > 0);
  assert.equal(kpiBatchRowError(row({ unit: "Furlongs" }), noUnits), null);
});

test("Unit is the last pasted / CSV column, matched case-insensitively", () => {
  assert.equal(KPI_BATCH_COLUMNS.at(-1).key, "unit");
  const cells = ["Rate", "Strategic", "", "", "", "", "", "", "90", "", "", "", "", "90", "percent"];
  assert.equal(kpiBatchRowFromCells(cells, LOOKUPS).unit, "Percent");
  // A row from before Unit existed still lines up, with no unit.
  assert.equal(kpiBatchRowFromCells(cells.slice(0, 14), LOOKUPS).unit, "");
  // Description stays a paste / CSV column even though the grids hide it.
  assert.ok(KPI_BATCH_COLUMNS.some((c) => c.key === "description"));
  const csv = "Name,Type,Description,5-Year Target,Target Y5,Unit\nRate,Strategic,Kept,\"1,250\",\"1,250\",Ratio\n";
  const [read] = readKpiTemplateCsv(csv, LOOKUPS);
  assert.deepEqual(
    [read.description, read.unit, read.fiveYearTarget, read.targetY5],
    ["Kept", "Ratio", "1250", "1250"],
  );
});

test("a target cell keeps digits and one decimal point only", () => {
  assert.equal(sanitizeKpiTargetInput("1,250.5"), "1250.5");
  assert.equal(sanitizeKpiTargetInput("abc12x"), "12");
  assert.equal(sanitizeKpiTargetInput("-5"), "5");
  assert.equal(sanitizeKpiTargetInput("1.2.3"), "1.23");
  assert.equal(sanitizeKpiTargetInput(" 7 "), "7");
  assert.equal(sanitizeKpiTargetInput(""), "");
});

test("a target shows thousands with commas when not being edited", () => {
  assert.equal(formatKpiTargetDisplay("1250000"), "1,250,000");
  assert.equal(formatKpiTargetDisplay("1250.5"), "1,250.5");
  assert.equal(formatKpiTargetDisplay("999"), "999");
  assert.equal(formatKpiTargetDisplay("0.25"), "0.25");
  assert.equal(formatKpiTargetDisplay("12."), "12.");
  assert.equal(formatKpiTargetDisplay(""), "");
  assert.equal(formatKpiTargetDisplay("abc"), "abc");
  // What the cell shows parses back to the same number.
  assert.equal(parseKpiTarget(formatKpiTargetDisplay("1250000")), 1250000);
});
