import type { DataSourceCellValue, DataSourceColumn, DataSourceColumnType, DataSourceEntry } from "@/lib/types";

export const MAX_COLUMN_FORMULA_LENGTH = 500;

export const isNumericDataColumn = (type: DataSourceColumnType) =>
  type === "number" || type === "calculated";

type CalculationError = Exclude<NonNullable<DataSourceEntry["calculationErrors"]>[string], "notSaved">;
type Result = { value: number; error?: never } | { value: null; error: CalculationError };
type Values = DataSourceEntry["values"];
type Evaluate = (values: Values) => Result;
type Operator = "+" | "-" | "*" | "/";
type FormulaColumn = Pick<DataSourceColumn, "colKey" | "label" | "dataType" | "formula">;
type SavedColumn = FormulaColumn & Pick<DataSourceColumn, "id">;

/** Key by column ID so deleting and recreating a column cannot reuse a result. */
export type StoredCalculations = Record<number, Result>;

const failure = (error: CalculationError): Result => ({ value: null, error });
const finite = (value: number): Result =>
  Number.isFinite(value) ? { value } : failure("invalidResult");

function readNumber(value: DataSourceCellValue | undefined): Result {
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    return failure("missingInput");
  }
  if (typeof value === "boolean") return failure("invalidResult");
  return finite(Number(value));
}

function applyOperator(operator: Operator, left: number, right: number): Result {
  switch (operator) {
    case "+": return finite(left + right);
    case "-": return finite(left - right);
    case "*": return finite(left * right);
    case "/": return right === 0 ? failure("divisionByZero") : finite(left / right);
  }
}

const precedence: Partial<Record<string, number>> = { "+": 1, "-": 1, "*": 2, "/": 2 };

/** Parse only arithmetic, decimals, and bracketed column keys. The formula
 *  length bounds the parsing work and the depth of the resulting expressions. */
export function compileColumnFormula(formula: string) {
  if (formula.length > MAX_COLUMN_FORMULA_LENGTH) return null;
  const tokens = formula.match(/\[[^\[\]\r\n]+\]|(?:\d+(?:\.\d*)?|\.\d+)|[+*/()×÷−-]|\S/g) ?? [];
  const references = new Set<string>();
  let cursor = 0;

  function expression(minPrecedence: number): Evaluate | null {
    const token = tokens[cursor++];
    let evaluate: Evaluate;
    if (token === "(") {
      const inner = expression(1);
      if (!inner || tokens[cursor++] !== ")") return null;
      evaluate = inner;
    } else if (token === "+" || token === "-" || token === "−") {
      const operand = expression(3);
      if (!operand) return null;
      evaluate = (values) => {
        const result = operand(values);
        return result.value === null || token === "+" ? result : finite(-result.value);
      };
    } else if (token?.startsWith("[") && token.endsWith("]")) {
      const key = token.slice(1, -1);
      references.add(key);
      evaluate = (values) => readNumber(Object.hasOwn(values, key) ? values[key] : undefined);
    } else if (token && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token) && Number.isFinite(Number(token))) {
      evaluate = () => ({ value: Number(token) });
    } else {
      return null;
    }

    while (cursor < tokens.length) {
      const operator = tokens[cursor].replace("×", "*").replace("÷", "/").replace("−", "-") as Operator;
      const rank = precedence[operator];
      if (rank == null || rank < minPrecedence) break;
      cursor += 1;
      const right = expression(rank + 1);
      if (!right) return null;
      const left = evaluate;
      evaluate = (values) => {
        const first = left(values);
        if (first.value === null) return first;
        const second = right(values);
        if (second.value === null) return second;
        return applyOperator(operator, first.value, second.value);
      };
    }
    return evaluate;
  }

  const evaluate = expression(1);
  return evaluate && cursor === tokens.length && references.size > 0
    ? { references, evaluate }
    : null;
}

export function validateColumnFormula(formula: string, columns: ReadonlyMap<string, FormulaColumn>) {
  const compiled = compileColumnFormula(formula);
  if (!compiled) return { error: "invalidFormula" as const };
  for (const key of compiled.references) {
    const input = columns.get(key);
    if (input?.dataType !== "number") {
      return { error: "invalidInput" as const, input: input?.label || key };
    }
  }
  return compiled;
}

/** Compile once per save, then snapshot each written row using its final inputs. */
export function createEntryCalculator(columns: SavedColumn[]) {
  const byKey = new Map(columns.map((column) => [column.colKey, column]));
  const formulas = columns
    .filter((column) => column.dataType === "calculated")
    .map((column) => ({
      id: column.id,
      formula: validateColumnFormula(column.formula ?? "", byKey),
    }));

  return (values: Values): StoredCalculations | null => {
    if (formulas.length === 0) return null;
    return Object.fromEntries(formulas.map(({ id, formula }) => [
      id,
      "evaluate" in formula ? formula.evaluate(values) : failure("invalidFormula"),
    ]));
  };
}

/** Expose saved results under the current column keys for display and mappings. */
export function createEntryCalculationReader(
  columns: Pick<DataSourceColumn, "id" | "colKey" | "dataType">[],
) {
  const calculatedColumns = columns.filter((column) => column.dataType === "calculated");
  return (raw: Values, stored: StoredCalculations | null): Pick<DataSourceEntry, "values" | "calculationErrors"> => {
    if (calculatedColumns.length === 0) return { values: raw };

    const values = { ...raw };
    const calculationErrors: NonNullable<DataSourceEntry["calculationErrors"]> = {};
    for (const { id, colKey } of calculatedColumns) {
      const result = stored?.[id];
      values[colKey] = result?.value ?? null;
      if (result?.error) calculationErrors[colKey] = result.error;
      if (!result) calculationErrors[colKey] = "notSaved";
    }
    return { values, calculationErrors };
  };
}
