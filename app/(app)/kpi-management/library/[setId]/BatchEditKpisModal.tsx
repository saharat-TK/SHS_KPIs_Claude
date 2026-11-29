"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Input,
  Modal,
  QueryBoundary,
  SegmentedControl,
  Select,
  Table,
  Td,
  Th,
  UnitSelect,
  useConfirm,
} from "@/components/ui";
import { useBulkUpdateLibraryKpis, useEdpexCatalog, useUnits } from "@/lib/data/hooks";
import { libraryKpisRepo } from "@/lib/data/repositories";
import {
  KPI_BATCH_MAX_ROWS,
  KPI_BATCH_TARGET_KEYS,
  categoriesForKpiType,
  checkKpiBatch,
  kpiBatchTargetIssues,
  setKpiBatchTarget,
  type KpiBatchLookups,
  type KpiBatchRow,
  type KpiBatchTargetKey,
} from "@/lib/kpi/kpiBatch";
import {
  KPI_BATCH_DEFAULT_SORT,
  KPI_BATCH_EDIT_PAGE_SIZE,
  changedBatchRows,
  isBatchRowEdited,
  kpiToBatchRow,
  sortBatchRows,
  type KpiBatchEditRow,
  type KpiBatchSort,
  type KpiBatchSortKey,
} from "@/lib/kpi/kpiBatchEdit";
import {
  areaAfterTopicChange,
  areasForTopic,
  EDPEX_INDICATOR_CODE_MAX,
  findEdpexArea,
} from "@/lib/kpi/edpex";
import { cn } from "@/lib/utils";
import type { KpiCategoryRecord } from "@/lib/types";
import { DraftBadge } from "../DraftBadge";
import { TargetInput } from "./TargetInput";
import { ROW_ERROR, nameCellClass } from "./batchGridStyles";

const ALL = "all";
const UNCATEGORISED = "none";
const NO_COMMITTEE = "none";

// Sticky header cells, centred: the grid scrolls both ways inside its own box.
const HEAD = "sticky top-0 z-20 bg-surface-lowest align-middle";
const INVALID = "border-error bg-error/10 focus:border-error focus:ring-error";

/** Edit the fields Batch Add creates — name, type, category, committee,
 *  EdPEx, unit and the targets — for many existing KPIs at once. A KPI's
 *  description is not in the grid and is never changed here.
 *
 *  Rows load fresh each time the modal opens. Filters (type, category,
 *  committee) and the sort (name, type or category; name A–Z first) use each
 *  KPI's values as loaded, so a row being re-typed stays where it is.
 *  Edits on every page and under every filter are kept and saved together;
 *  only changed rows are sent, in one transaction (PATCH /api/library-kpis/bulk).
 *  The checks are Batch Add's (lib/kpi/kpiBatch.ts), and Save stays disabled
 *  while any edited row breaks one. */
export function BatchEditKpisModal({
  open,
  onClose,
  setId,
  kpiTypes,
  categories,
  committees,
  startYear,
}: {
  open: boolean;
  onClose: () => void;
  setId: number;
  kpiTypes: { id: string; label: string }[];
  categories: KpiCategoryRecord[];
  committees: { id: string; name: string }[];
  /** The set's first B.E. year, to label the Y1–Y5 target columns. */
  startYear?: number;
}) {
  const save = useBulkUpdateLibraryKpis(setId);
  const confirm = useConfirm();
  const edpexQ = useEdpexCatalog();
  const edpex = useMemo(() => edpexQ.data ?? [], [edpexQ.data]);
  const unitsQ = useUnits();

  const [originals, setOriginals] = useState<KpiBatchEditRow[]>([]);
  const [rows, setRows] = useState<KpiBatchEditRow[]>([]);
  const [drafts, setDrafts] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [catFilter, setCatFilter] = useState(ALL);
  const [committeeFilter, setCommitteeFilter] = useState(ALL);
  const [sort, setSort] = useState<KpiBatchSort>(KPI_BATCH_DEFAULT_SORT);
  const [page, setPage] = useState(0);
  const askingRef = useRef(false);

  // Fresh rows every time it opens: closing always discards or follows a save.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setTypeFilter(ALL);
    setCatFilter(ALL);
    setCommitteeFilter(ALL);
    setSort(KPI_BATCH_DEFAULT_SORT);
    setPage(0);
    libraryKpisRepo
      .listBySet(setId, { withTargets: true })
      .then((kpis) => {
        if (cancelled) return;
        const loaded = kpis.map(kpiToBatchRow);
        setOriginals(loaded);
        setRows(loaded);
        setDrafts(new Set(kpis.filter((k) => k.isDraft).map((k) => k.id)));
      })
      .catch(() => !cancelled && setLoadError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, setId]);

  // A KPI may hold a unit no longer in the admin list; keeping it is allowed.
  const lookups: KpiBatchLookups = useMemo(() => {
    const units = [
      ...new Set([
        ...(unitsQ.data ?? []).map((u) => u.unitNameEn),
        ...originals.map((r) => r.unit).filter(Boolean),
      ]),
    ];
    return { kpiTypes, categories, committees, edpex, units };
  }, [kpiTypes, categories, committees, edpex, unitsQ.data, originals]);
  // The whole set is in the grid, so duplicates are found among the rows.
  const check = useMemo(() => checkKpiBatch(rows, lookups, []), [rows, lookups]);
  const checkById = useMemo(
    () => new Map(rows.map((r, i) => [r.id, check.rows[i]])),
    [rows, check],
  );
  const originalById = useMemo(() => new Map(originals.map((r) => [r.id, r])), [originals]);
  const changed = useMemo(() => changedBatchRows(originals, rows), [originals, rows]);
  const changedWithErrors = changed.filter((r) => checkById.get(r.id)?.error);

  // Filters and the sort use each KPI as it loaded.
  const filtered = useMemo(() => {
    const kept = rows.filter((row) => {
      const o = originalById.get(row.id) ?? row;
      if (typeFilter !== ALL && o.kpiType !== typeFilter) return false;
      if (committeeFilter === NO_COMMITTEE ? o.committeeId : committeeFilter !== ALL && o.committeeId !== committeeFilter) {
        return false;
      }
      if (catFilter === UNCATEGORISED) return !o.categoryId;
      return catFilter === ALL || o.categoryId === catFilter;
    });
    return sortBatchRows(kept, originals, sort, {
      kpiType: (id) => kpiTypes.find((t) => t.id === id)?.label ?? id,
      category: (id) => categories.find((c) => c.id === id)?.label ?? id,
    });
  }, [rows, originals, originalById, typeFilter, catFilter, committeeFilter, sort, kpiTypes, categories]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / KPI_BATCH_EDIT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const first = currentPage * KPI_BATCH_EDIT_PAGE_SIZE;
  const pageRows = filtered.slice(first, first + KPI_BATCH_EDIT_PAGE_SIZE);

  // Where the edited rows with errors are, so ones on other pages are findable.
  const errorPages = [
    ...new Set(
      changedWithErrors
        .map((r) => filtered.findIndex((f) => f.id === r.id))
        .filter((i) => i >= 0)
        .map((i) => Math.floor(i / KPI_BATCH_EDIT_PAGE_SIZE) + 1),
    ),
  ];
  const hiddenErrors = changedWithErrors.filter((r) => !filtered.some((f) => f.id === r.id)).length;

  const filterCategories =
    typeFilter === ALL ? categories : categoriesForKpiType(categories, typeFilter);

  const tooMany = changed.length > KPI_BATCH_MAX_ROWS;
  const canSave =
    changed.length > 0 && changedWithErrors.length === 0 && !tooMany && !save.isPending;

  const update = (id: number, patch: Partial<KpiBatchRow>) =>
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        // Same follow-ups as Batch Add: a type change drops a category from the
        // other taxonomy, a topic change drops an area that is not its own.
        if (
          patch.kpiType !== undefined &&
          next.categoryId &&
          !categoriesForKpiType(categories, next.kpiType).some((c) => c.id === next.categoryId)
        ) {
          next.categoryId = "";
        }
        if (patch.edpexTopicId !== undefined) {
          next.edpexAreaId = areaAfterTopicChange(edpex, next.edpexAreaId, next.edpexTopicId);
        }
        return next;
      }),
    );
  const setTarget = (id: number, key: KpiBatchTargetKey, value: string) =>
    setRows((rs) => rs.map((r) => (r.id === id ? setKpiBatchTarget(r, key, value) : r)));

  // Escape, the backdrop, X and Cancel all come here. The ref ignores a second
  // Escape while the discard question is already up.
  const guardedClose = async () => {
    if (askingRef.current || save.isPending) return;
    if (changed.length > 0) {
      askingRef.current = true;
      const discard = await confirm({
        title: "Discard batch edits?",
        message: `${changed.length} edited ${changed.length === 1 ? "KPI" : "KPIs"} will not be saved.`,
        confirmLabel: "Discard",
        tone: "danger",
      });
      askingRef.current = false;
      if (!discard) return;
    }
    onClose();
  };

  const submit = () =>
    save.mutate(changed, {
      onSuccess: () => onClose(),
    });

  const changeFilter = (apply: () => void) => {
    apply();
    setPage(0);
  };

  // The active column flips direction; another column starts A–Z.
  const sortBy = (key: KpiBatchSortKey) =>
    changeFilter(() =>
      setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" })),
    );
  const sortProps = (key: KpiBatchSortKey) => ({
    sortable: true,
    sortDir: sort.key === key ? sort.dir : null,
    onSort: () => sortBy(key),
  });

  return (
    <Modal
      open={open}
      onClose={() => void guardedClose()}
      size="full"
      fillHeight
      gutter="roomy"
      title="Batch Edit KPIs"
      subtitle="Edit the KPIs of this set together. Changes on every page are kept and saved in one go."
      footer={
        <>
          <div className="mr-auto flex flex-wrap items-center gap-sm">
            <Badge tone={changed.length > 0 ? "info" : "neutral"}>
              {changed.length} edited
            </Badge>
            {changedWithErrors.length > 0 && (
              <Badge tone="error">
                {changedWithErrors.length}{" "}
                {changedWithErrors.length === 1 ? "edited row needs" : "edited rows need"} fixing
                {errorPages.length > 0 &&
                  ` · page ${errorPages.join(", ")}`}
                {hiddenErrors > 0 && ` · ${hiddenErrors} hidden by filters`}
              </Badge>
            )}
            {check.duplicateCount > 0 && (
              <Badge tone="warning">
                {check.duplicateCount} duplicate {check.duplicateCount === 1 ? "name" : "names"}
              </Badge>
            )}
            {tooMany && <Badge tone="error">At most {KPI_BATCH_MAX_ROWS} KPIs per save</Badge>}
          </div>
          <Button variant="ghost" onClick={() => void guardedClose()}>
            Cancel
          </Button>
          <Button disabled={!canSave} onClick={submit}>
            {save.isPending
              ? "Saving…"
              : `Save ${changed.length} ${changed.length === 1 ? "KPI" : "KPIs"}`}
          </Button>
        </>
      }
    >
      {/* min-w-0 lets the grid scroll inside the dialog instead of widening it;
          flex-1 + min-h-0 let it take the height the filters and pager leave. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-md">
        <div className="flex flex-wrap items-end gap-md">
          <div className="flex flex-col gap-xs">
            <span className="text-label-md text-on-surface">KPI Type</span>
            <SegmentedControl
              items={[{ id: ALL, label: "All" }, ...kpiTypes]}
              active={typeFilter}
              onChange={(id) =>
                changeFilter(() => {
                  setTypeFilter(id);
                  setCatFilter(ALL);
                })
              }
              ariaLabel="Filter by KPI type"
              selectionStyle="sliding"
              className="h-[32px]"
            />
          </div>
          <label className="flex flex-col gap-xs">
            <span className="text-label-md text-on-surface">Category</span>
            <Select
              aria-label="Filter by category"
              className="h-[32px] w-auto min-w-[14rem]"
              value={catFilter}
              onChange={(e) => changeFilter(() => setCatFilter(e.target.value))}
            >
              <option value={ALL}>All categories</option>
              <option value={UNCATEGORISED}>Uncategorised</option>
              {filterCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-xs">
            <span className="text-label-md text-on-surface">Committee</span>
            <Select
              aria-label="Filter by committee"
              className="h-[32px] w-auto min-w-[14rem]"
              value={committeeFilter}
              onChange={(e) => changeFilter(() => setCommitteeFilter(e.target.value))}
            >
              <option value={ALL}>All committees</option>
              <option value={NO_COMMITTEE}>No committee</option>
              {committees.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        </div>

        <QueryBoundary isLoading={loading} isError={loadError}>
          {filtered.length === 0 ? (
            <p className="rounded border border-hairline px-lg py-xl text-center text-body-sm text-mute">
              {rows.length === 0 ? "This set has no KPIs yet." : "No KPIs match these filters."}
            </p>
          ) : (
            <div className="min-h-[240px] min-w-0 flex-1 overflow-hidden rounded border border-hairline">
              <Table scrollClassName="h-full overflow-y-auto">
                <thead>
                  <tr>
                    <Th
                      className={cn(HEAD, nameCellClass(), "sm:z-30 px-sm")}
                      align="center"
                      {...sortProps("name")}
                    >
                      KPI Name *
                    </Th>
                    <Th className={cn(HEAD, "px-sm")} align="center" {...sortProps("kpiType")}>
                      Type
                    </Th>
                    <Th className={cn(HEAD, "px-sm")} align="center" {...sortProps("categoryId")}>
                      Category
                    </Th>
                    <Th className={cn(HEAD, "px-sm")} align="center">Committee</Th>
                    <Th className={cn(HEAD, "px-sm")} align="center">EdPEx Topic</Th>
                    <Th className={cn(HEAD, "px-sm")} align="center">EdPEx Area</Th>
                    <Th className={cn(HEAD, "px-sm")} align="center">EdPEx Indicator</Th>
                    <Th className={cn(HEAD, "px-sm")} align="center">Unit</Th>
                    {KPI_BATCH_TARGET_KEYS.map((key, t) => (
                      <Th key={key} className={cn(HEAD, "px-xs whitespace-nowrap")} align="center">
                        {t === 0 ? (
                          <span title="5-Year Target (required)">5-Yr *</span>
                        ) : (
                          <span title={`Year ${t} target`}>
                            Y{t}
                            {t === 5 && " *"}
                            {startYear ? (
                              <span className="block text-caption-sm text-mute">
                                {startYear + t - 1}
                              </span>
                            ) : null}
                          </span>
                        )}
                      </Th>
                    ))}
                    <Th className={cn(HEAD, "px-sm")} align="center">Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, p) => {
                    const n = first + p + 1; // position in the filtered list
                    const rowCheck = checkById.get(row.id);
                    const original = originalById.get(row.id);
                    const edited = original ? isBatchRowEdited(original, row) : false;
                    const issues = kpiBatchTargetIssues(row);
                    const rowCategories = categoriesForKpiType(categories, row.kpiType);
                    const rowAreas = areasForTopic(edpex, row.edpexTopicId);
                    // Any rule error turns the whole row red, edited or not;
                    // red wins over the blue "edited" tint.
                    const hasError = Boolean(rowCheck?.error);
                    return (
                      <tr
                        key={row.id}
                        data-invalid={hasError || undefined}
                        className={cn(
                          "border-t border-hairline align-top",
                          hasError ? ROW_ERROR : edited && "bg-primary-container/5",
                        )}
                      >
                        <Td className={cn(nameCellClass({ error: hasError }), "sm:z-10 px-sm py-xs")}>
                          <div className="flex items-center gap-xs">
                            <span
                              aria-hidden
                              title={hasError ? "Needs fixing" : edited ? "Edited" : undefined}
                              className={cn(
                                "h-[36px] w-[3px] shrink-0 rounded-full",
                                hasError ? "bg-error" : edited ? "bg-primary" : "bg-transparent",
                              )}
                            />
                            <Input
                              aria-label={`KPI name, row ${n}`}
                              className={cn(
                                "min-w-[16rem]",
                                rowCheck?.error?.startsWith("Name") && INVALID,
                              )}
                              value={row.name}
                              onChange={(e) => update(row.id, { name: e.target.value })}
                            />
                            {drafts.has(row.id) && <DraftBadge />}
                          </div>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Select
                            aria-label={`KPI type, row ${n}`}
                            className="min-w-[8rem]"
                            value={row.kpiType}
                            onChange={(e) => update(row.id, { kpiType: e.target.value })}
                          >
                            {kpiTypes.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                            <UnknownOption value={row.kpiType} known={kpiTypes} />
                          </Select>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Select
                            aria-label={`Category, row ${n}`}
                            className="min-w-[11rem]"
                            value={row.categoryId}
                            onChange={(e) => update(row.id, { categoryId: e.target.value })}
                          >
                            <option value="">Uncategorised</option>
                            {rowCategories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                            <UnknownOption
                              value={row.categoryId}
                              known={rowCategories}
                              label={categories.find((c) => c.id === row.categoryId)?.label}
                            />
                          </Select>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Select
                            aria-label={`Committee, row ${n}`}
                            className="min-w-[11rem]"
                            value={row.committeeId}
                            onChange={(e) => update(row.id, { committeeId: e.target.value })}
                          >
                            <option value="">No committee</option>
                            {committees.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                            <UnknownOption value={row.committeeId} known={committees} />
                          </Select>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Select
                            aria-label={`EdPEx topic, row ${n}`}
                            className="w-[8rem] min-w-[8rem]"
                            value={row.edpexTopicId}
                            onChange={(e) => update(row.id, { edpexTopicId: e.target.value })}
                          >
                            <option value="">None</option>
                            {edpex.map((t) => (
                              <option key={t.id} value={t.id} title={t.name}>
                                {t.id} · {t.name}
                              </option>
                            ))}
                            <UnknownOption value={row.edpexTopicId} known={edpex} />
                          </Select>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Select
                            aria-label={`EdPEx area, row ${n}`}
                            className="w-[8rem] min-w-[8rem]"
                            value={row.edpexAreaId}
                            disabled={!row.edpexTopicId && !row.edpexAreaId}
                            onChange={(e) => update(row.id, { edpexAreaId: e.target.value })}
                          >
                            <option value="">{row.edpexTopicId ? "None" : "Topic first"}</option>
                            {rowAreas.map((a) => (
                              <option key={a.id} value={a.id} title={a.name}>
                                {a.id} · {a.name}
                              </option>
                            ))}
                            <UnknownOption
                              value={row.edpexAreaId}
                              known={rowAreas}
                              label={findEdpexArea(edpex, row.edpexAreaId)?.id}
                              wrongLabel="other topic"
                            />
                          </Select>
                        </Td>
                        <Td className="px-sm py-xs">
                          <Input
                            aria-label={`EdPEx indicator code, row ${n}`}
                            className="w-[7rem] min-w-[7rem]"
                            maxLength={EDPEX_INDICATOR_CODE_MAX}
                            placeholder={row.edpexAreaId ? `${row.edpexAreaId}-1` : "7.1ข-4"}
                            value={row.edpexIndicatorCode}
                            onChange={(e) =>
                              update(row.id, { edpexIndicatorCode: e.target.value })
                            }
                          />
                        </Td>
                        <Td className="px-sm py-xs">
                          <UnitSelect
                            aria-label={`Unit, row ${n}`}
                            className={cn(
                              "w-[8rem] min-w-[8rem]",
                              rowCheck?.error?.startsWith("Unknown unit") && INVALID,
                            )}
                            value={row.unit}
                            onChange={(unit) => update(row.id, { unit })}
                          />
                        </Td>
                        {KPI_BATCH_TARGET_KEYS.map((key, t) => (
                          <Td key={key} className="px-xs py-xs">
                            <TargetInput
                              label={`${t === 0 ? "5-Year Target" : `Year ${t} target`}, row ${n}`}
                              value={row[key]}
                              issue={issues[key]}
                              onChange={(value) => setTarget(row.id, key, value)}
                            />
                          </Td>
                        ))}
                        <Td className="px-sm py-xs">
                          <div className="flex min-h-[36px] w-[12rem] items-center">
                            <EditStatus
                              error={rowCheck?.error ?? null}
                              duplicate={rowCheck?.duplicate ?? false}
                              edited={edited}
                            />
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}
        </QueryBoundary>

        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span className="text-caption-sm text-mute">
              Showing {first + 1}–{first + pageRows.length} of {filtered.length}
              {filtered.length !== rows.length && ` (filtered from ${rows.length})`}
            </span>
            <div className="flex items-center gap-xs">
              <Button
                size="sm"
                variant="outline"
                icon="chevron_left"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                Prev
              </Button>
              <span className="px-xs text-caption-sm text-mute">
                Page {currentPage + 1} of {pageCount}
              </span>
              <Button
                size="sm"
                variant="outline"
                iconRight="chevron_right"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}

        <p className="text-caption-sm text-mute">
          Every KPI needs a 5-Year Target, and Y5 must equal it — typing either one fills the
          other. Y1–Y4 are optional and must not exceed the 5-Year Target. Targets take numbers
          only. Descriptions are edited in each KPI&apos;s editor. Cells that break a
          rule are outlined in red; hover one for the reason. Draft KPIs (marked D) stay drafts;
          edits to the others reach active performance records when saved.
        </p>
      </div>
    </Modal>
  );
}

/** Keep a stored value that is no longer selectable, so the select shows it
 *  (and the row its error) rather than a blank. */
function UnknownOption({
  value,
  known,
  label,
  wrongLabel,
}: {
  value: string;
  known: { id: string }[];
  label?: string;
  wrongLabel?: string;
}) {
  if (!value || known.some((k) => k.id === value)) return null;
  return (
    <option value={value}>
      {label ? `${label} (${wrongLabel ?? "wrong type"})` : `${value} (not found)`}
    </option>
  );
}

function EditStatus({
  error,
  duplicate,
  edited,
}: {
  error: string | null;
  duplicate: boolean;
  edited: boolean;
}) {
  if (error) {
    return (
      <span className="line-clamp-2 text-caption-sm leading-tight text-error" title={error}>
        {error}
      </span>
    );
  }
  if (duplicate) {
    return (
      <span className="text-caption-sm text-[#8a4b00]" title="Another KPI has this name">
        duplicate name{edited ? " · edited" : ""}
      </span>
    );
  }
  return edited ? (
    <span className="text-caption-sm font-medium text-primary">edited</span>
  ) : (
    <span className="text-caption-sm text-mute">unchanged</span>
  );
}
