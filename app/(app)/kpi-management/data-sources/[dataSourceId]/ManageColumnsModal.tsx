"use client";

import { useEffect, useRef, useState } from "react";
import { Modal, Button, Field, Input, Select, UnitSelect } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { useSaveDataSourceColumns } from "@/lib/data/hooks";
import { useT } from "@/lib/i18n/useT";
import {
  DATA_SOURCE_COLUMN_TYPES,
  isDerivedOptionType,
  slugifyColumnKey,
  uniqueColumnKey,
} from "@/lib/kpi/dataSources";
import { MULTIPLE_TYPES, REF_TARGET_TYPE, validateColumnConfig } from "@/lib/kpi/columnLinks";
import {
  isNumericDataColumn,
  MAX_COLUMN_FORMULA_LENGTH,
  validateColumnFormula,
} from "@/lib/kpi/calculatedColumns";
import type { DataSourceColumn, DataSourceColumnType, DataSourceEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

/** A row in the editor. `id` is present for columns that already exist — the
 *  API matches on it so a rename keeps the col_key, and with it every value
 *  already recorded under that key. */
interface Draft {
  key: string; // React list key only; not the col_key
  id?: number;
  colKey?: string;
  label: string;
  dataType: DataSourceColumnType;
  unit: string | null;
  options: string[];
  formula: string;
  isRequired: boolean;
  /** "Ref by" target, as the target draft's `key` (new columns have no col_key yet). */
  refKey: string | null;
  isMultiple: boolean;
  share: boolean;
}

let draftSeq = 0;
const newDraft = (): Draft => ({
  key: `draft-${(draftSeq += 1)}`,
  label: "",
  dataType: "text",
  unit: null,
  options: [],
  formula: "",
  isRequired: false,
  refKey: null,
  isMultiple: false,
  share: false,
});

const toDrafts = (columns: DataSourceColumn[]): Draft[] => {
  const keyOf = new Map(columns.map((c) => [c.colKey, `col-${c.id}`]));
  return columns.map((c) => ({
    key: `col-${c.id}`,
    id: c.id,
    colKey: c.colKey,
    label: c.label,
    dataType: c.dataType,
    unit: c.unit,
    options: c.options ?? [],
    formula: c.formula ?? "",
    isRequired: c.isRequired,
    refKey: c.refColKey ? (keyOf.get(c.refColKey) ?? null) : null,
    isMultiple: !!c.isMultiple,
    share: c.autoFill === "share",
  }));
};

/** Drop link settings a type change or a removal has made meaningless, so the
 *  editor never holds a setting the row no longer shows. */
const normalizeLinks = (ds: Draft[]): Draft[] => {
  const byKey = new Map(ds.map((d) => [d.key, d]));
  return ds.map((d) => {
    const target = d.refKey ? byKey.get(d.refKey) : undefined;
    const refOk = !!target && REF_TARGET_TYPE[d.dataType] === target.dataType;
    return {
      ...d,
      refKey: refOk ? d.refKey : null,
      isMultiple: d.isMultiple && MULTIPLE_TYPES.includes(d.dataType),
      share: d.share && d.dataType === "number",
      isRequired: d.isRequired && d.dataType !== "calculated",
    };
  });
};

export function ManageColumnsModal({
  open,
  onClose,
  dataSourceId,
  columns,
  previewValues,
}: {
  open: boolean;
  onClose: () => void;
  dataSourceId: number;
  columns: DataSourceColumn[];
  previewValues?: DataSourceEntry["values"];
}) {
  const t = useT();
  const save = useSaveDataSourceColumns();
  const [drafts, setDrafts] = useState<Draft[]>([]);

  // Re-seed whenever the modal opens so a cancelled edit is discarded.
  useEffect(() => {
    if (open) setDrafts(toDrafts(columns));
  }, [open, columns]);

  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts((ds) =>
      normalizeLinks(
        ds.map((d) => {
          if (d.key === key) return { ...d, ...patch };
          // Only one column may take multiple values: ticking one unticks the rest.
          return patch.isMultiple ? { ...d, isMultiple: false } : d;
        }),
      ),
    );

  const remove = (key: string) =>
    setDrafts((ds) => normalizeLinks(ds.filter((d) => d.key !== key)));

  const move = (key: string, delta: number) =>
    setDrafts((ds) => {
      const i = ds.findIndex((d) => d.key === key);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= ds.length) return ds;
      const next = [...ds];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const reservedKeys = new Set([
    ...columns.map((column) => column.colKey),
    ...drafts.flatMap((draft) => draft.colKey ? [draft.colKey] : []),
  ]);
  const columnKeys = new Map(drafts.map((draft) => {
    const key = draft.colKey ?? uniqueColumnKey(slugifyColumnKey(draft.label), reservedKeys);
    reservedKeys.add(key);
    return [draft.key, key];
  }));
  const formulaColumns = drafts.map((draft) => ({
    ...draft,
    colKey: columnKeys.get(draft.key)!,
  }));
  const formulaColumnsByKey = new Map(formulaColumns.map((draft) => [draft.colKey, draft]));
  const numberColumns = formulaColumns.filter((draft) => draft.dataType === "number" && draft.label.trim());
  const formulas = new Map(formulaColumns
    .filter((draft) => draft.dataType === "calculated")
    .map((draft) => [draft.key, validateColumnFormula(draft.formula, formulaColumnsByKey)]));

  const insertReference = (formulaKey: string, inputKey: string, formula: string) => {
    setDrafts((previous) => previous.map((draft) => {
      if (draft.key === formulaKey) return { ...draft, formula };
      // Hold this key if a new input column is renamed or reordered before Save.
      if (draft.key === inputKey) return { ...draft, colKey: columnKeys.get(inputKey) };
      return draft;
    }));
  };

  const problems = [
    ...drafts.flatMap((d) => {
      if (!d.label.trim()) return [t("dataSources.columns.problemLabelRequired")];
      if (d.dataType === "select" && d.options.filter(Boolean).length === 0) {
        return [t("dataSources.columns.problemNeedsOption", { label: d.label.trim() })];
      }
      const formula = formulas.get(d.key);
      if (formula && "error" in formula) {
        return [formula.error === "invalidInput"
          ? t("dataSources.columns.formulaInvalidInput", { label: d.label, input: formula.input })
          : t("dataSources.columns.formulaInvalid", { label: d.label })];
      }
      return [];
    }),
    // Same rules the API enforces, keyed by draft key since new columns have no col_key yet.
    ...validateColumnConfig(
      drafts.map((d) => ({
        colKey: d.key,
        label: d.label,
        dataType: d.dataType,
        isRequired: d.isRequired,
        refColKey: d.refKey,
        isMultiple: d.isMultiple,
        autoFill: d.share ? "share" : null,
      })),
      t,
    ),
  ];
  const valid = problems.length === 0;
  const indexOf = new Map(drafts.map((d, i) => [d.key, i]));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("dataSources.columns.title")}
      subtitle={t("dataSources.columns.subtitle")}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("dataSources.modal.cancel")}
          </Button>
          <Button
            disabled={!valid || save.isPending}
            onClick={() =>
              save.mutate(
                {
                  id: dataSourceId,
                  columns: drafts.map((d) => ({
                    id: d.id,
                    colKey: columnKeys.get(d.key),
                    label: d.label.trim(),
                    dataType: d.dataType,
                    unit: d.unit,
                    options: d.dataType === "select" ? d.options.filter(Boolean) : null,
                    formula: d.dataType === "calculated" ? d.formula.trim() : null,
                    isRequired: d.isRequired,
                    refIndex: d.refKey ? (indexOf.get(d.refKey) ?? null) : null,
                    isMultiple: d.isMultiple,
                    autoFill: d.share ? "share" : null,
                  })),
                },
                { onSuccess: onClose },
              )
            }
          >
            {save.isPending
              ? t("dataSources.modal.saving")
              : t("dataSources.columns.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        {drafts.length === 0 ? (
          <p className="text-body-sm text-mute">
            {t("dataSources.columns.noColumns")}
          </p>
        ) : (
          <div className="flex flex-col gap-sm">
            {drafts.map((d, i) => (
              <ColumnRow
                key={d.key}
                draft={d}
                refCandidates={drafts.filter(
                  (o) => o.key !== d.key && REF_TARGET_TYPE[d.dataType] === o.dataType,
                )}
                formulaEditor={d.dataType === "calculated" && (
                  <FormulaEditor
                    draft={d}
                    inputs={numberColumns}
                    compiled={formulas.get(d.key)}
                    previewValues={previewValues}
                    onChange={(formula) => update(d.key, { formula })}
                    onInsert={(inputKey, formula) => insertReference(d.key, inputKey, formula)}
                  />
                )}
                isFirst={i === 0}
                isLast={i === drafts.length - 1}
                onChange={(patch) => update(d.key, patch)}
                onRemove={() => remove(d.key)}
                onMove={(delta) => move(d.key, delta)}
              />
            ))}
          </div>
        )}

        {problems.length > 0 && (
          <p className="text-body-sm text-error">{problems[0]}</p>
        )}

        <div className="border-t border-hairline pt-md">
          <Button
            variant="ghost"
            icon="add"
            onClick={() => setDrafts((ds) => [...ds, newDraft()])}
          >
            {t("dataSources.columns.addColumn")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ColumnRow({
  draft,
  refCandidates,
  formulaEditor,
  isFirst,
  isLast,
  onChange,
  onRemove,
  onMove,
}: {
  draft: Draft;
  /** Columns this one may be "ref by" (Programs columns, for faculty/curriculum). */
  refCandidates: Draft[];
  formulaEditor: React.ReactNode;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<Draft>) => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
}) {
  const t = useT();
  const key = draft.colKey ?? slugifyColumnKey(draft.label || "column");

  return (
    <div className="rounded-md border border-hairline p-md">
      <div className="flex flex-wrap items-end gap-sm">
        <div className="min-w-[12rem] flex-1">
          <Field label={t("dataSources.columns.labelField")}>
            <Input
              value={draft.label}
              onChange={(e) => onChange({ label: e.target.value })}
              placeholder={t("dataSources.columns.labelPlaceholder")}
            />
          </Field>
        </div>
        <div className="w-40">
          <Field label={t("dataSources.columns.typeField")}>
            <Select
              value={draft.dataType}
              disabled={draft.id != null && draft.dataType === "calculated"}
              onChange={(e) =>
                onChange({ dataType: e.target.value as DataSourceColumnType })
              }
            >
              {DATA_SOURCE_COLUMN_TYPES.filter(
                (type) => type !== "calculated" || draft.id == null || draft.dataType === "calculated",
              ).map((type) => (
                <option key={type} value={type}>
                  {t(`dataSources.columnType.${type}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {isNumericDataColumn(draft.dataType) && (
          <div className="w-40">
            <Field label={t("dataSources.columns.unitField")}>
              <UnitSelect
                value={draft.unit ?? ""}
                onChange={(unit) => onChange({ unit: unit || null })}
              />
            </Field>
          </div>
        )}
        {draft.dataType !== "calculated" && (
          <label className="flex items-center gap-xs pb-sm text-body-sm">
            <input
              type="checkbox"
              checked={draft.isRequired}
              onChange={(e) => onChange({ isRequired: e.target.checked })}
            />
            {t("dataSources.columns.required")}
          </label>
        )}
        <div className="flex items-center gap-xxs pb-xs">
          <IconButton
            icon="arrow_upward"
            label={t("dataSources.columns.moveUp")}
            disabled={isFirst}
            onClick={() => onMove(-1)}
          />
          <IconButton
            icon="arrow_downward"
            label={t("dataSources.columns.moveDown")}
            disabled={isLast}
            onClick={() => onMove(1)}
          />
          <IconButton
            icon="delete"
            label={t("dataSources.columns.removeColumn")}
            onClick={onRemove}
          />
        </div>
      </div>

      {formulaEditor}

      {draft.dataType === "select" && (
        <div className="mt-sm">
          <Field
            label={t("dataSources.columns.optionsField")}
            hint={t("dataSources.columns.optionsHint")}
          >
            <Input
              value={draft.options.join(", ")}
              onChange={(e) =>
                onChange({
                  options: e.target.value.split(",").map((o) => o.trim()),
                })
              }
              placeholder={t("dataSources.columns.optionsPlaceholder")}
            />
          </Field>
        </div>
      )}

      {(REF_TARGET_TYPE[draft.dataType] ||
        MULTIPLE_TYPES.includes(draft.dataType) ||
        draft.dataType === "number") && (
        <div className="mt-sm flex flex-wrap items-end gap-md">
          {REF_TARGET_TYPE[draft.dataType] && (
            <div className="w-64">
              <Field
                label={t("dataSources.columns.refBy")}
                hint={
                  refCandidates.length === 0
                    ? t("dataSources.columns.refByNoCandidates")
                    : t("dataSources.columns.refByHint")
                }
              >
                <Select
                  value={draft.refKey ?? ""}
                  disabled={refCandidates.length === 0}
                  onChange={(e) => onChange({ refKey: e.target.value || null })}
                >
                  <option value="">{t("dataSources.columns.refNone")}</option>
                  {refCandidates.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label.trim() || t("dataSources.columns.unnamedColumn")}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          {MULTIPLE_TYPES.includes(draft.dataType) && (
            <label
              className="flex items-center gap-xs pb-sm text-body-sm"
              title={t("dataSources.columns.multipleHint")}
            >
              <input
                type="checkbox"
                checked={draft.isMultiple}
                onChange={(e) => onChange({ isMultiple: e.target.checked })}
              />
              {t("dataSources.columns.multipleInput")}
            </label>
          )}
          {draft.dataType === "number" && (
            <label
              className="flex items-center gap-xs pb-sm text-body-sm"
              title={t("dataSources.columns.shareHint")}
            >
              <input
                type="checkbox"
                checked={draft.share}
                onChange={(e) => onChange({ share: e.target.checked })}
              />
              {t("dataSources.columns.shareLabel")}
            </label>
          )}
        </div>
      )}

      {isDerivedOptionType(draft.dataType) && (
        <p className="mt-sm flex items-center gap-xs text-caption-sm text-mute">
          <Icon name="auto_awesome" className="text-[16px]" />
          {draft.dataType === "faculty" || draft.dataType === "program" || draft.dataType === "curriculum"
            ? t(`dataSources.columns.derived.${draft.dataType}`)
            : null}
        </p>
      )}

      <p className="mt-xs text-caption-sm text-mute">
        {t("dataSources.columns.storedAs")} <code>{key}</code>
        {draft.id ? "" : ` ${t("dataSources.columns.newSuffix")}`}
      </p>
    </div>
  );
}

function FormulaEditor({
  draft,
  inputs,
  compiled,
  previewValues,
  onChange,
  onInsert,
}: {
  draft: Draft;
  inputs: Array<Draft & { colKey: string }>;
  compiled?: ReturnType<typeof validateColumnFormula>;
  previewValues?: DataSourceEntry["values"];
  onChange: (formula: string) => void;
  onInsert: (key: string, formula: string) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = compiled && "evaluate" in compiled
    ? compiled.evaluate(
        previewValues ?? Object.fromEntries([...compiled.references].map((key) => [key, 1])),
      )
    : null;

  return (
    <div className="mt-sm flex flex-col gap-xs">
      <div className="flex flex-wrap items-start gap-sm">
        <div className="min-w-[14rem] flex-1">
          <Field label={t("dataSources.columns.formulaField")} hint={t("dataSources.columns.formulaHint")}>
            <Input
              ref={inputRef}
              className="font-mono"
              value={draft.formula}
              maxLength={MAX_COLUMN_FORMULA_LENGTH}
              onChange={(event) => onChange(event.target.value)}
              placeholder="[total_cost] / [quantity]"
            />
          </Field>
        </div>
        <div className="w-52">
          <Field label={t("dataSources.columns.formulaInputLabel")}>
            <Select
              value=""
              disabled={inputs.length === 0}
              onChange={(event) => {
                const column = inputs.find((candidate) => candidate.key === event.target.value);
                if (!column) return;
                const start = inputRef.current?.selectionStart ?? draft.formula.length;
                const end = inputRef.current?.selectionEnd ?? start;
                const reference = `[${column.colKey}]`;
                const formula = draft.formula.slice(0, start) + reference + draft.formula.slice(end);
                if (formula.length > MAX_COLUMN_FORMULA_LENGTH) return;
                onInsert(column.key, formula);
                requestAnimationFrame(() => {
                  inputRef.current?.focus();
                  inputRef.current?.setSelectionRange(start + reference.length, start + reference.length);
                });
              }}
            >
              <option value="">{t(inputs.length
                ? "dataSources.columns.formulaSelectInput"
                : "dataSources.columns.formulaNoInputs")}</option>
              {inputs.map((column) => (
                <option key={column.key} value={column.key}>
                  {column.label} [{column.colKey}]
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      {preview && (
        <p aria-live="polite" className="text-body-sm text-mute">
          {t(previewValues ? "dataSources.columns.formulaPreviewRow" : "dataSources.columns.formulaPreviewSample", {
            value: preview.error ? t(`dataSources.calculation.${preview.error}`) : String(preview.value),
          })}
        </p>
      )}
      <p className="text-caption-sm text-mute">{t("dataSources.columns.formulaKpiHint")}</p>
    </div>
  );
}

function IconButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-md text-mute transition-colors",
        disabled ? "opacity-30" : "hover:bg-surface-container-high hover:text-on-surface",
      )}
    >
      <Icon name={icon} className="text-[18px]" />
    </button>
  );
}
