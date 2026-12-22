import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv } from "../lib/csv.ts";
import {
  compileColumnFormula,
  createEntryCalculationReader,
  createEntryCalculator,
  validateColumnFormula,
} from "../lib/kpi/calculatedColumns.ts";
import { aggregate, matchesFilters, validateMappings } from "../lib/kpi/dataSourceFilters.ts";
import {
  buildEntryTemplateCsv,
  entryFingerprint,
  readEntryTemplateCsv,
  validateEntryValues,
} from "../lib/kpi/dataSources.ts";
import { groupEntries, perRowColKeys } from "../lib/kpi/entryGroups.ts";

const total = { id: 1, colKey: "total_cost", label: "Total cost", dataType: "number" };
const quantity = { id: 2, colKey: "quantity", label: "Quantity", dataType: "number" };
const unit = {
  id: 3,
  colKey: "unit_cost",
  label: "Unit cost",
  dataType: "calculated",
  formula: "[total_cost] / [quantity]",
};
const columns = [total, quantity, unit];
const calculate = createEntryCalculator(columns);
const read = createEntryCalculationReader(columns);
const row = (id, values) => ({ id, year: 2569, quarter: 1, values });

test("formulas use precedence, parentheses, decimals, and signed numbers", () => {
  const formula = compileColumnFormula("([total_cost] + .5) × −2 + [quantity] ÷ 2");
  assert.deepEqual([...formula.references], ["total_cost", "quantity"]);
  assert.deepEqual(formula.evaluate({ total_cost: 5.5, quantity: 4 }), { value: -10 });
  assert.deepEqual(compileColumnFormula("[quantity] / 2 / 2").evaluate({ quantity: 8 }), { value: 2 });
  assert.equal(compileColumnFormula("1 + 2"), null);
  assert.equal(compileColumnFormula("sum([quantity])"), null);
  assert.equal(compileColumnFormula("[quantity] +"), null);
  assert.equal(compileColumnFormula("[quantity] + " + "0".repeat(500)), null);
});

test("stable references survive label changes and reject missing or non-Number inputs", () => {
  const renamed = { ...total, label: "Invoice total" };
  const lookup = new Map([unit, quantity, renamed].map((column) => [column.colKey, column]));
  assert.equal(validateColumnFormula(unit.formula, lookup).evaluate({ total_cost: 1200, quantity: 4 }).value, 300);
  assert.deepEqual(validateColumnFormula("[unit_cost] + 1", lookup), {
    error: "invalidInput", input: "Unit cost",
  });
  lookup.delete("quantity");
  assert.deepEqual(validateColumnFormula(unit.formula, lookup), {
    error: "invalidInput", input: "quantity",
  });
  lookup.set("quantity", { ...quantity, dataType: "text" });
  assert.deepEqual(validateColumnFormula(unit.formula, lookup), {
    error: "invalidInput", input: "Quantity",
  });
});

test("calculation stores numbers and failures separately from the entered cells", () => {
  const raw = { total_cost: 1200, quantity: 4 };
  assert.deepEqual(calculate(raw), { 3: { value: 300 } });
  assert.deepEqual(raw, { total_cost: 1200, quantity: 4 });
  assert.equal(calculate({ total_cost: 0, quantity: 4 })[3].value, 0);
  for (const [input, reason] of [[0, "divisionByZero"], [null, "missingInput"], ["oops", "invalidResult"]]) {
    const inputs = { total_cost: 1200, quantity: input };
    const stored = JSON.parse(JSON.stringify(calculate(inputs)));
    const result = read(inputs, stored);
    assert.equal(result.values.unit_cost, null);
    assert.equal(result.calculationErrors.unit_cost, reason);
  }
  assert.throws(() => validateEntryValues(columns, { ...raw, unit_cost: 999 }), /cannot be entered manually/);
});

test("formula edits leave the saved result in place until the row is saved again", () => {
  const inputs = { total_cost: 1200, quantity: 4 };
  const stored = calculate(inputs);
  const updated = [total, quantity, { ...unit, formula: "([total_cost] / [quantity]) * 2" }];
  const readUpdated = createEntryCalculationReader(updated);
  assert.equal(readUpdated(inputs, stored).values.unit_cost, 300);
  const savedAgain = createEntryCalculator(updated)(inputs);
  assert.equal(readUpdated(inputs, savedAgain).values.unit_cost, 600);
});

test("rows without a saved result stay blank, including for a recreated column", () => {
  const inputs = { total_cost: 1200, quantity: 4 };
  const blank = read(inputs, null);
  assert.equal(blank.values.unit_cost, null);
  assert.equal(blank.calculationErrors.unit_cost, "notSaved");
  const readRecreated = createEntryCalculationReader([total, quantity, { ...unit, id: 4 }]);
  assert.equal(readRecreated(inputs, calculate(inputs)).values.unit_cost, null);
});

test("KPI mappings treat calculated values as numbers and skip unavailable results", () => {
  const rows = [
    row(1, { total_cost: 1200, quantity: 4 }),
    row(2, { total_cost: 1000, quantity: 2 }),
    row(3, { total_cost: 0, quantity: 2 }),
    row(4, { total_cost: 50, quantity: 0 }),
    row(5, { total_cost: 5000, quantity: 2 }),
  ].map((entry) => ({
    ...entry,
    ...read(entry.values, entry.id === 5 ? null : calculate(entry.values)),
  }));
  const [mapping] = validateMappings(columns, "quarterly", [{
    aggregation: "avg", columnKey: unit.colKey, filters: [],
  }]);
  assert.equal(aggregate(mapping.aggregation, mapping.columnKey, rows), 800 / 3);
  const [filtered] = validateMappings(columns, "quarterly", [{
    aggregation: "ratio_of", columnKey: total.colKey, numeratorColumnKey: unit.colKey,
    filters: [{ field: unit.colKey, operator: "gte", value: "0" }],
  }]);
  assert.equal(filtered.numeratorColumnKey, unit.colKey);
  assert.deepEqual(rows.filter((entry) => matchesFilters(entry, columns, filtered.filters)).map((entry) => entry.id), [1, 2, 3]);
});

test("imports ignore calculated cells and duplicate detection uses raw value identity", () => {
  const csv = buildEntryTemplateCsv({ sourceName: "Costs", grain: "quarterly", columns });
  assert.doesNotMatch(csv, /Unit cost/);
  const imported = readEntryTemplateCsv({
    rows: parseCsv("Year,Quarter,Total cost,Quantity,Unit cost\n2569,1,1200,4,999"),
    grain: "quarterly",
    columns,
  });
  assert.deepEqual(imported.headerErrors, []);
  assert.deepEqual(imported.rows[0].errors, []);
  assert.deepEqual(imported.rows[0].values, { total_cost: 1200, quantity: 4 });
  const values = imported.rows[0].values;
  assert.equal(
    entryFingerprint(columns, 2569, 1, values),
    entryFingerprint(columns, 2569, 1, read(values, calculate(values)).values),
  );
});

test("a grouped entry keeps its calculated values on the individual rows", () => {
  const grouped = [
    total,
    { ...quantity, autoFill: "share" },
    unit,
    { colKey: "author", dataType: "faculty", isMultiple: true },
  ];
  assert.ok(perRowColKeys(grouped).has("unit_cost"));
  assert.equal(groupEntries([
    row(1, { total_cost: 10, quantity: 0.5, unit_cost: 20, author: "a" }),
    row(2, { total_cost: 10, quantity: 0.25, unit_cost: 40, author: "b" }),
  ], grouped).length, 1);
});
