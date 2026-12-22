import type { DataSourceCellValue, DataSourceColumn, DataSourceColumnType, DataSourceEntry } from "@/lib/types";

export const MAX_COLUMN_FORMULA_LENGTH = 500;

export const isNumericDataColumn = (type: DataSourceColumnType) =>
  type === "number" || type === "calculated";

type CalculationError = NonNullable<DataSourceEntry["calculationErrors"]>[string];
type Result = { value: number; error?: never } | { value: null; error: CalculationError };
type Values = DataSourceEntry["values"];
type Evaluate = (values: Values) => Result;
type Operator = "+" | "-" | "*" | "/";
type FormulaColumn = Pick<DataSourceColumn, "colKey" | "label" | "dataType" | "formula">;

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

/** One evaluator per source shape, shared by the entries API and KPI feed.
 *  Derived values overlay raw values in the response and are never persisted. */
export function calculateEntryColumns(columns: FormulaColumn[]) {
  const byKey = new Map(columns.map((column) => [column.colKey, column]));
  const formulas = columns
    .filter((column) => column.dataType === "calculated")
    .map((column) => ({
      key: column.colKey,
      formula: validateColumnFormula(column.formula ?? "", byKey),
    }));

  return <Entry extends { values: Values }>(entry: Entry): Entry & Pick<DataSourceEntry, "calculationErrors"> => {
    if (formulas.length === 0) return entry;

    const results = formulas.map(({ key, formula }) => ({
      key,
      result: "evaluate" in formula ? formula.evaluate(entry.values) : failure("invalidFormula"),
    }));
    const calculationErrors = Object.fromEntries(
      results.flatMap(({ key, result }) => result.error ? [[key, result.error]] : []),
    );
    return {
      ...entry,
      values: { ...entry.values, ...Object.fromEntries(results.map(({ key, result }) => [key, result.value])) },
      calculationErrors,
    };
  };
}
