import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv } from "../lib/csv.ts";
import {
  calculateEntryColumns,
  compileColumnFormula,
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

const total = { colKey: "total_cost", label: "Total cost", dataType: "number" };
const quantity = { colKey: "quantity", label: "Quantity", dataType: "number" };
const unit = {
  colKey: "unit_cost",
  label: "Unit cost",
  dataType: "calculated",
  formula: "[total_cost] / [quantity]",
};
const columns = [total, quantity, unit];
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

test("calculation projects numbers and readable failures without changing stored cells", () => {
  const calculate = calculateEntryColumns(columns);
  const raw = row(1, { total_cost: 1200, quantity: 4, unit_cost: 999 });
  assert.equal(calculate(raw).values.unit_cost, 300);
  assert.equal(raw.values.unit_cost, 999);
  assert.equal(calculate(row(2, { total_cost: 0, quantity: 4 })).values.unit_cost, 0);
  for (const [input, reason] of [[0, "divisionByZero"], [null, "missingInput"], ["oops", "invalidResult"]]) {
    const result = calculate(row(3, { total_cost: 1200, quantity: input }));
    assert.equal(result.values.unit_cost, null);
    assert.equal(result.calculationErrors.unit_cost, reason);
  }
  assert.throws(() => validateEntryValues(columns, raw.values), /cannot be entered manually/);
});

test("KPI mappings treat calculated values as numbers and skip unavailable results", () => {
  const calculate = calculateEntryColumns(columns);
  const rows = [
    row(1, { total_cost: 1200, quantity: 4 }),
    row(2, { total_cost: 1000, quantity: 2 }),
    row(3, { total_cost: 0, quantity: 2 }),
    row(4, { total_cost: 50, quantity: 0 }),
  ].map(calculate);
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
  assert.equal(
    entryFingerprint(columns, 2569, 1, imported.rows[0].values),
    entryFingerprint(columns, 2569, 1, calculateEntryColumns(columns)(row(1, imported.rows[0].values)).values),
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
