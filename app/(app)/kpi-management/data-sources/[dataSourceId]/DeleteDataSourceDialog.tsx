"use client";

import { useMemo, useState } from "react";
import { Modal, Button, Field, Input, RadioGroup, Select } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { useDeleteDataSource } from "@/lib/data/hooks";
import { useT } from "@/lib/i18n/useT";
import {
  DATA_SOURCE_DELETE_PHRASES,
  secretaryDeleteBlocked,
  type DataSourceDeleteMode,
} from "@/lib/kpi/dataSources";
import type { DataSource, DataSourceEntry } from "@/lib/types";

/** Delete from a data source: only its data (all, or one year's), its data
 *  and columns (KPI links go too, since they map columns), or the whole
 *  source. Each choice says what it removes and needs its own typed phrase.
 *
 *  The server enforces who may do this (canDeleteDataSource) and clears the KPI
 *  values the deleted entries fed; this only collects the choice. */
export function DeleteDataSourceDialog({
  open,
  onClose,
  source,
  entries,
  columnCount,
  linkCount,
  blockedForeignFeeds = 0,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  source: DataSource;
  entries: DataSourceEntry[];
  columnCount: number;
  linkCount: number;
  /** For a secretary acting as such: how many links feed another committee's
   *  KPI. While above 0, "data and columns" and "entire source" are greyed
   *  out — the route would refuse them (secretaryDeleteBlocked). */
  blockedForeignFeeds?: number;
  onDeleted: (mode: DataSourceDeleteMode) => void;
}) {
  const t = useT();
  const remove = useDeleteDataSource();
  const [mode, setMode] = useState<DataSourceDeleteMode>("data");
  // "" = all years.
  const [year, setYear] = useState("");
  const [typed, setTyped] = useState("");

  // Calendar (BE) years that hold entries, newest first, with their counts.
  const years = useMemo(() => {
    const counts = new Map<number, number>();
    for (const e of entries) counts.set(e.year, (counts.get(e.year) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[0] - a[0]);
  }, [entries]);

  const entryCount = entries.length;
  const yearEntries = year === "" ? entryCount : (years.find(([y]) => String(y) === year)?.[1] ?? 0);
  const phrase = DATA_SOURCE_DELETE_PHRASES[mode];
  const unlocked = typed.trim().toLowerCase() === phrase.toLowerCase();
  // Nothing to delete in "data only" when there are no entries at all.
  const nothingToDelete = mode === "data" && yearEntries === 0;
  const canSubmit =
    unlocked &&
    !nothingToDelete &&
    !secretaryDeleteBlocked(mode, blockedForeignFeeds) &&
    !remove.isPending;

  const removesStructure = t("dataSources.detail.deleteDialog.removesStructure", {
    entries: entryCount,
    columns: columnCount,
    links: linkCount,
  });
  const blocked = (m: DataSourceDeleteMode) => secretaryDeleteBlocked(m, blockedForeignFeeds);
  const blockedHint = t("dataSources.detail.deleteDialog.blockedForeign", {
    count: blockedForeignFeeds,
  });
  const options = [
    {
      value: "data" as const,
      label: t("dataSources.detail.deleteDialog.modeData"),
      hint: `${t("dataSources.detail.deleteDialog.modeDataHint")} (${t(
        "dataSources.detail.deleteDialog.removesData",
        { entries: yearEntries },
      )})`,
    },
    {
      value: "structure" as const,
      label: t("dataSources.detail.deleteDialog.modeStructure"),
      hint: blocked("structure")
        ? blockedHint
        : `${t("dataSources.detail.deleteDialog.modeStructureHint")} (${removesStructure})`,
      disabled: blocked("structure"),
    },
    {
      value: "all" as const,
      label: t("dataSources.detail.deleteDialog.modeAll"),
      hint: blocked("all")
        ? blockedHint
        : `${t("dataSources.detail.deleteDialog.modeAllHint")} (${removesStructure})`,
      disabled: blocked("all"),
    },
  ];

  const close = () => {
    if (remove.isPending) return;
    setMode("data");
    setYear("");
    setTyped("");
    onClose();
  };

  const submit = () => {
    if (!canSubmit) return;
    remove.mutate(
      { id: source.id, mode, year: mode === "data" && year !== "" ? Number(year) : null },
      {
        onSuccess: () => {
          setMode("data");
          setYear("");
          setTyped("");
          onDeleted(mode);
        },
      },
    );
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("dataSources.detail.deleteDialog.title")}
      size="mdWide"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={remove.isPending}>
            {t("dataSources.detail.deleteDialog.cancel")}
          </Button>
          <Button
            variant="danger"
            icon="delete"
            disabled={!canSubmit}
            className={!canSubmit ? "opacity-40" : undefined}
            onClick={submit}
          >
            {remove.isPending ? "…" : t("dataSources.detail.deleteDialog.confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        <div className="flex items-start gap-md">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-error/10 text-error">
            <Icon name="warning" size={22} />
          </div>
          <p className="pt-tiny text-body-sm text-on-surface">
            {t("dataSources.detail.deleteDialog.intro", { name: source.name })}
          </p>
        </div>

        <RadioGroup
          name="data-source-delete-mode"
          value={mode}
          options={options}
          onChange={(m) => {
            setMode(m);
            // A phrase typed for one option must not unlock another.
            setTyped("");
          }}
        />

        {mode === "data" && years.length > 0 && (
          <Field label={t("dataSources.detail.deleteDialog.yearLabel")}>
            <Select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">
                {t("dataSources.detail.deleteDialog.allYears", { count: entryCount })}
              </option>
              {years.map(([y, n]) => (
                <option key={y} value={String(y)}>
                  {t("dataSources.detail.deleteDialog.yearOption", { year: y, count: n })}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <p className="rounded border border-hairline bg-surface-soft px-md py-sm text-caption-sm text-mute">
          {t("dataSources.detail.deleteDialog.kpiNote")}
        </p>

        <div className="flex flex-col gap-xs">
          <label htmlFor="ds-delete-phrase" className="text-caption-sm text-mute">
            {t("dataSources.detail.deleteDialog.typePhrase", { phrase })}
          </label>
          <Input
            id="ds-delete-phrase"
            autoComplete="off"
            value={typed}
            placeholder={phrase}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && canSubmit) {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
      </div>
    </Modal>
  );
}
