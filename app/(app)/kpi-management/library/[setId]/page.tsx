"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  PageHeader,
  Card,
  Table,
  Th,
  Td,
  Tr,
  Button,
  Badge,
  Tabs,
  SegmentedControl,
  Select,
  UnitSelect,
  QueryBoundary,
  EmptyState,
  Modal,
  Field,
  Input,
  ActionMenu,
  useConfirm,
  useToast,
} from "@/components/ui";
import { RequirePermission } from "@/components/shell/Guard";
import { useBreadcrumbLabel } from "@/components/shell/BreadcrumbLabels";
import {
  useStrategicSet,
  useLibraryKpis,
  useCreateLibraryKpi,
  useDeleteLibraryKpi,
  useKpiCategories,
  useKpiTypes,
  useCommittees,
  useEdpexCatalog,
} from "@/lib/data/hooks";
import { EdpexSelects, type EdpexValue } from "../../EdpexSelects";
import { edpexIndicatorCodeError } from "@/lib/kpi/edpex";
import {
  KPI_TYPES,
  type KpiCategoryRecord,
  type KpiType,
  type LibraryKpi,
} from "@/lib/types";
import {
  categoriesOfType,
  categoryIdForKpiType,
  categoryTaxonomyForKpiType,
} from "@/lib/kpi/categories";
import { describeKpiDeletion } from "@/lib/kpi/deletion";
import { parseKpiTarget } from "@/lib/kpi/kpiBatch";
import {
  buildKpiRankingCode,
  compareKpiRanking,
  findDuplicateRankingKpi,
  nextRankingNumber,
  parseRankingNumber,
} from "@/lib/kpi/ranking";
import { validateAnnualTargets } from "@/lib/kpi/targets";
import { ManageCategoriesModal } from "./ManageCategoriesModal";
import { BatchAddKpisModal } from "./BatchAddKpisModal";
import { BatchEditKpisModal } from "./BatchEditKpisModal";
import { KpiDetailDrawer } from "./kpis/[kpiId]/KpiDetail";
import { DraftBadge } from "../DraftBadge";
import { downloadCsv } from "@/lib/csv";
import { buildKpiTemplateCsv, type KpiBatchLookups } from "@/lib/kpi/kpiBatch";
import { buildKpiExportCsv, buildKpiExportFilename } from "@/lib/kpi/kpiExport";
import { libraryKpisRepo } from "@/lib/data/repositories";

// Keyed on the seeded ids; kpi_type is user-extensible now, so unknown ids fall
// back to a neutral tone rather than rendering undefined.
const TYPE_TONE: Record<string, "primary" | "info" | "neutral"> = {
  strategic: "primary",
  operational: "info",
  routine: "neutral",
};
const FALLBACK_TYPE_LABELS = new Map<string, string>(
  KPI_TYPES.map((type) => [type.id, type.label]),
);
type SortKey = "ranking" | "name" | "type";
type SortState = { key: SortKey; dir: "asc" | "desc" };

export default function SetDetailPage() {
  return (
    <RequirePermission action="configure_kpis">
      <SetDetail />
    </RequirePermission>
  );
}

function SetDetail() {
  const router = useRouter();
  const params = useParams<{ setId: string }>();
  const setId = Number(params.setId);

  const setQ = useStrategicSet(setId);
  const kpisQ = useLibraryKpis(setId);
  const categoriesQ = useKpiCategories(setId);
  const kpiTypesQ = useKpiTypes();
  const committeesQ = useCommittees();
  const create = useCreateLibraryKpi();
  const del = useDeleteLibraryKpi(setId);
  const confirm = useConfirm();

  // Show the set's name (not its id) in the breadcrumb.
  useBreadcrumbLabel(`/kpi-management/library/${setId}`, setQ.data?.name);

  const [cat, setCat] = useState<string>("all");
  const [selectedKpiType, setSelectedKpiType] = useState<string>("strategic");
  const [committeeFilter, setCommitteeFilter] = useState<string>("all");
  const [sort, setSort] = useState<SortState | null>({ key: "ranking", dir: "asc" });
  const [showCreate, setShowCreate] = useState(false);
  // Clicking a KPI row opens its editor in a right-side drawer, the same way
  // the performance record page opens its KPIs.
  const [selectedKpiId, setSelectedKpiId] = useState<number | null>(null);
  const [showBatch, setShowBatch] = useState(false);
  const [showBatchEdit, setShowBatchEdit] = useState(false);
  const [showManageCats, setShowManageCats] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [exporting, setExporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const edpexQ = useEdpexCatalog();
  const { toast } = useToast();

  const categories = useMemo(() => categoriesQ.data ?? [], [categoriesQ.data]);
  const kpis = useMemo(() => kpisQ.data ?? [], [kpisQ.data]);
  const kpiTypes = useMemo(() => kpiTypesQ.data ?? [], [kpiTypesQ.data]);
  const committees = useMemo(() => committeesQ.data ?? [], [committeesQ.data]);
  const kpiTypeById = useMemo(
    () => new Map(kpiTypes.map((type) => [type.id, type])),
    [kpiTypes],
  );

  const kpiTypeOptions = useMemo(
    () =>
      kpiTypesQ.data
        ?.slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((type) => ({ id: type.id, label: type.kpiTypeName })) ?? KPI_TYPES,
    [kpiTypesQ.data],
  );
  const activeKpiType = kpiTypeOptions.some((type) => type.id === selectedKpiType)
    ? selectedKpiType
    : "strategic";

  const existingNames = useMemo(() => kpis.map((k) => k.name), [kpis]);
  const activeCategories = useMemo(
    () =>
      categoriesOfType(categories, categoryTaxonomyForKpiType(activeKpiType)),
    [categories, activeKpiType],
  );
  const typeLabel = (id: string) =>
    kpiTypeById.get(id)?.kpiTypeName ?? FALLBACK_TYPE_LABELS.get(id) ?? id;

  // Committee and KPI type narrow the pool first. The category tabs and their
  // counts then operate on that intersection.
  const committeeScoped = useMemo(
    () =>
      committeeFilter === "all"
        ? kpis
        : kpis.filter((k) => k.committeeId === committeeFilter),
    [kpis, committeeFilter],
  );
  const typeScoped = useMemo(
    () => committeeScoped.filter((k) => k.kpiType === activeKpiType),
    [committeeScoped, activeKpiType],
  );

  const tabs = useMemo(
    () => [
      { id: "all", label: "All", count: typeScoped.length },
      ...activeCategories.map((c) => ({
        id: c.id,
        label: c.label,
        count: typeScoped.filter(
          (k) => categoryIdForKpiType(k, activeKpiType) === c.id,
        ).length,
      })),
    ],
    [activeCategories, typeScoped, activeKpiType],
  );
  // A deleted category cannot remain active. Type changes also reset `cat` in
  // the interaction handler below, before the next taxonomy is rendered.
  const activeCat =
    cat === "all" || activeCategories.some((category) => category.id === cat) ? cat : "all";

  const rows = useMemo(
    () =>
      activeCat === "all"
        ? typeScoped
        : typeScoped.filter(
            (k) => categoryIdForKpiType(k, activeKpiType) === activeCat,
          ),
    [typeScoped, activeCat, activeKpiType],
  );
  const selectedTypeTotal = useMemo(
    () => kpis.filter((k) => k.kpiType === activeKpiType).length,
    [kpis, activeKpiType],
  );
  const sortedRows = useMemo(() => {
    if (!sort) return rows;

    if (sort.key === "ranking") {
      return [...rows].sort((left, right) => compareKpiRanking(left, right, sort.dir));
    }

    const valueFor = (kpi: (typeof rows)[number]): string | number => {
      if (sort.key === "name") return kpi.name;

      // Match the Performance table: type order is admin-configurable and is
      // therefore more meaningful than alphabetical ids or labels.
      return kpiTypeById.get(kpi.kpiType)?.sortOrder ?? 99;
    };

    return [...rows].sort((left, right) => {
      const leftValue = valueFor(left);
      const rightValue = valueFor(right);
      const comparison =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue), undefined, {
              sensitivity: "base",
              numeric: true,
            });
      return sort.dir === "asc" ? comparison : -comparison;
    });
  }, [rows, sort, kpiTypeById]);
  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );

  const set = setQ.data;

  // Same shape Batch Add builds, so the template and the export resolve
  // labels exactly as an import will.
  const csvLookups: KpiBatchLookups = useMemo(
    () => ({ kpiTypes: kpiTypeOptions, categories, committees, edpex: edpexQ.data ?? [] }),
    [kpiTypeOptions, categories, committees, edpexQ.data],
  );

  const downloadTemplate = () => {
    if (!set) return;
    downloadCsv(
      `kpi-template-${set.startYear}-${set.endYear}.csv`,
      buildKpiTemplateCsv(csvLookups, set.name, set.startYear),
    );
  };

  // Whole set, whatever the filters show. Fetched fresh with annual targets,
  // which the cached list does not carry.
  const exportKpis = async () => {
    if (!set) return;
    setExporting(true);
    try {
      const withTargets = await libraryKpisRepo.listBySet(setId, { withTargets: true });
      downloadCsv(buildKpiExportFilename(set), buildKpiExportCsv(withTargets, csvLookups, set));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not export KPIs", "error");
    } finally {
      setExporting(false);
    }
  };

  // No usage pre-check: the API refuses with a 409 when an active record holds
  // recorded progress, and jsonOrThrow surfaces that message in the error
  // toast. Same shape as the sub-KPI delete in MetricEditor.
  const askDelete = async (k: LibraryKpi) => {
    if (
      await confirm({
        title: "Delete KPI",
        message: describeKpiDeletion(k.name, k.metricCount ?? 0),
        confirmLabel: "Delete",
        confirmPhrase: "DELETE",
      })
    ) {
      del.mutate(k.id);
    }
  };

  return (
    <>
      <PageHeader
        title={set ? set.name : "Strategic Set"}
        description={
          set
            ? `${set.startYear}–${set.endYear} · ${set.status}`
            : "Loading…"
        }
        actions={
          <>
            <Button
              variant="ghost"
              icon="arrow_back"
              onClick={() => router.push("/kpi-management/library")}
            >
              All Sets
            </Button>
            <Button icon="add" onClick={() => setShowCreate(true)}>
              Add KPI
            </Button>
            <Button
              variant="outline"
              icon="playlist_add"
              onClick={() => setShowBatch(true)}
            >
              Batch Add
            </Button>
            <Button
              variant="outline"
              icon="edit_note"
              disabled={kpis.length === 0}
              title={kpis.length === 0 ? "This set has no KPIs yet" : undefined}
              onClick={() => setShowBatchEdit(true)}
            >
              Batch Edit
            </Button>
            <Button
              variant="ghost"
              icon="category"
              onClick={() => setShowManageCats(true)}
            >
              Manage Categories
            </Button>
            <ActionMenu
              label="CSV actions"
              items={[
                {
                  icon: "download",
                  label: "Download template",
                  disabled: !set,
                  onSelect: downloadTemplate,
                },
                {
                  icon: "upload_file",
                  label: "Import CSV…",
                  onSelect: () => importInputRef.current?.click(),
                },
                {
                  icon: "file_export",
                  label: exporting ? "Exporting…" : "Export KPIs (CSV)",
                  disabled: !set || kpis.length === 0 || exporting,
                  title: kpis.length === 0 ? "This set has no KPIs yet" : undefined,
                  onSelect: () => void exportKpis(),
                },
              ]}
            />
            <input
              ref={importInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // allow picking the same file again
                if (!file) return;
                setImportFile(file);
                setShowBatch(true);
              }}
            />
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-md">
        <Field label="Committee">
          <Select
            value={committeeFilter}
            onChange={(e) => setCommitteeFilter(e.target.value)}
            className="!h-[28px] w-auto min-w-[200px] rounded-lg"
          >
            <option value="all">All Committees</option>
            {committees.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-xs">
          <span className="text-label-md text-on-surface">KPI Type</span>
          <SegmentedControl
            items={kpiTypeOptions}
            active={activeKpiType}
            onChange={(typeId) => {
              setSelectedKpiType(typeId);
              setCat("all");
            }}
            ariaLabel="KPI type"
            selectionStyle="sliding"
            className="h-[28px]"
          />
        </div>
      </div>

      <Tabs items={tabs} active={activeCat} onChange={setCat} variant="filled" />

      <Card elevated className="overflow-hidden">
        <QueryBoundary isLoading={kpisQ.isLoading} isError={kpisQ.isError}>
          {rows.length === 0 ? (
            <EmptyState
              title={
                selectedTypeTotal === 0
                  ? `No ${typeLabel(activeKpiType)} KPIs in this set`
                  : "No KPIs match these filters"
              }
              message={
                selectedTypeTotal === 0
                  ? `Add a KPI and assign it the ${typeLabel(activeKpiType)} type to populate this view.`
                  : "Try a different committee or category, or add a KPI to this strategic set."
              }
              action={
                <div className="flex flex-wrap justify-center gap-sm">
                  <Button icon="add" onClick={() => setShowCreate(true)}>
                    Add KPI
                  </Button>
                  <Button
                    variant="outline"
                    icon="playlist_add"
                    onClick={() => setShowBatch(true)}
                  >
                    Batch Add
                  </Button>
                </div>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th
                    sortable
                    sortDir={sort?.key === "ranking" ? sort.dir : null}
                    onSort={() => toggleSort("ranking")}
                    className="w-[72px] whitespace-nowrap"
                  >
                    No.
                  </Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "name" ? sort.dir : null}
                    onSort={() => toggleSort("name")}
                  >
                    KPI Name
                  </Th>
                  <Th
                    sortable
                    sortDir={sort?.key === "type" ? sort.dir : null}
                    onSort={() => toggleSort("type")}
                    align="center"
                  >
                    Type
                  </Th>
                  <Th align="center">Weight</Th>
                  <Th align="center">Sub-KPIs</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((k) => (
                  <Tr key={k.id} onClick={() => setSelectedKpiId(k.id)}>
                    <Td className="w-[72px] font-sans font-medium tabular-nums whitespace-nowrap">
                      {k.rankingCode ? (
                        k.rankingCode
                      ) : (
                        <span className="text-caption-sm text-mute">—</span>
                      )}
                    </Td>
                    <Td className="font-medium">
                      <span className="inline-flex items-center gap-xs">
                        {k.name}
                        {k.isDraft && <DraftBadge />}
                      </span>
                    </Td>
                    <Td align="center">
                      <Badge tone={TYPE_TONE[k.kpiType] ?? "neutral"}>
                        {typeLabel(k.kpiType)}
                      </Badge>
                    </Td>
                    <Td align="center">{k.weight}%</Td>
                    <Td align="center">{k.metricCount ?? 0}</Td>
                    {/* The whole cell stops propagation so the row's own
                        navigate-on-click can't fire behind the menu. */}
                    <Td align="right" onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        label={`Actions for ${k.name}`}
                        items={[
                          {
                            icon: "tune",
                            label: "Configure",
                            onSelect: () => setSelectedKpiId(k.id),
                          },
                          {
                            icon: "delete",
                            label: "Delete",
                            tone: "danger",
                            onSelect: () => askDelete(k),
                          },
                        ]}
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </QueryBoundary>
      </Card>

      <CreateKpiModal
        open={showCreate}
        submitting={create.isPending}
        categories={categories}
        kpiTypes={kpiTypes.map((t) => ({ id: t.id, label: t.kpiTypeName }))}
        existingKpis={kpis}
        startYear={set?.startYear}
        onClose={() => setShowCreate(false)}
        onCreate={(input) =>
          create.mutate(
            { setId, ...input },
            {
              onSuccess: (created) => {
                setShowCreate(false);
                setSelectedKpiId((created as LibraryKpi).id);
              },
            },
          )
        }
      />

      <BatchAddKpisModal
        open={showBatch}
        onClose={() => setShowBatch(false)}
        setId={setId}
        kpiTypes={kpiTypeOptions}
        categories={categories}
        committees={committees}
        existingNames={existingNames}
        defaultKpiType={activeKpiType}
        defaultCommitteeId={committeeFilter === "all" ? "" : committeeFilter}
        setName={set?.name}
        startYear={set?.startYear}
        importFile={importFile}
        onImportConsumed={() => setImportFile(null)}
      />

      <BatchEditKpisModal
        open={showBatchEdit}
        onClose={() => setShowBatchEdit(false)}
        setId={setId}
        kpiTypes={kpiTypeOptions}
        categories={categories}
        committees={committees}
        startYear={set?.startYear}
      />

      <KpiDetailDrawer
        setId={setId}
        kpiId={selectedKpiId ?? 0}
        open={selectedKpiId != null}
        onClose={() => setSelectedKpiId(null)}
      />

      <ManageCategoriesModal
        open={showManageCats}
        onClose={() => setShowManageCats(false)}
        setId={setId}
        categories={categories}
        kpiCountFor={(id) =>
          // Either taxonomy counts as "in use" — a Routine category is
          // referenced through routineCategoryId, not categoryId.
          kpis.filter((k) => k.categoryId === id || k.routineCategoryId === id).length
        }
      />
    </>
  );
}

const EMPTY_EDPEX: EdpexValue = { edpexTopicId: "", edpexAreaId: "", edpexIndicatorCode: "" };

function CreateKpiModal({
  open,
  onClose,
  onCreate,
  categories,
  kpiTypes,
  existingKpis,
  submitting,
  startYear,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    categoryId: string | null;
    routineCategoryId: string | null;
    kpiType: KpiType;
    rankingCode: string | null;
    rankingNumber: number | null;
    weight: number;
    unit: string;
    edpexTopicId: string | null;
    edpexAreaId: string | null;
    edpexIndicatorCode: string | null;
    fiveYearTarget: number | null;
    annualTargets: { yearNo: number; targetValue: number }[];
  }) => void;
  categories: KpiCategoryRecord[];
  kpiTypes: { id: string; label: string }[];
  existingKpis: LibraryKpi[];
  submitting: boolean;
  /** The set's first B.E. year, to label Y1–Y5. */
  startYear?: number;
}) {
  const edpexCatalog = useEdpexCatalog();
  const [name, setName] = useState("");
  const [edpex, setEdpex] = useState<EdpexValue>(EMPTY_EDPEX);
  const [categoryId, setCategoryId] = useState("");
  const [routineCategoryId, setRoutineCategoryId] = useState("");
  const [kpiType, setKpiType] = useState<KpiType>("operational");
  const [rankingNumber, setRankingNumber] = useState("");
  const [weight, setWeight] = useState(100);
  const [unit, setUnit] = useState("Item");
  // Typed text; "" is blank. Year 1–5 in order.
  const [fiveYear, setFiveYear] = useState("");
  const [years, setYears] = useState<string[]>(["", "", "", "", ""]);

  useEffect(() => {
    if (open) {
      setName("");
      setCategoryId("");
      setRoutineCategoryId("");
      setKpiType("operational");
      setRankingNumber("");
      setWeight(100);
      setUnit("Item");
      setEdpex(EMPTY_EDPEX);
      setFiveYear("");
      setYears(["", "", "", "", ""]);
    }
  }, [open]);

  // Targets are optional; the editor's cap rule applies (lib/kpi/targets.ts).
  const fiveYearTarget = parseKpiTarget(fiveYear);
  const yearTargets = years.map((v, i) => ({ yearNo: i + 1, targetValue: parseKpiTarget(v) }));
  const targetError = Number.isNaN(fiveYearTarget)
    ? "5-Year Target must be a number"
    : fiveYearTarget != null && fiveYearTarget < 0
      ? "5-Year Target cannot be negative"
      : (() => {
          const bad = yearTargets.find((t) => Number.isNaN(t.targetValue));
          if (bad) return `Year ${bad.yearNo} target must be a number`;
          const cap = validateAnnualTargets(fiveYearTarget, yearTargets);
          return cap.ok ? null : cap.error;
        })();

  const strategicCategories = categoriesOfType(categories, "strategic");
  const routineCategories = categoriesOfType(categories, "routine");
  // Routine KPIs group by the ด้านที่ taxonomy (routine_category_id); every
  // other type by the Strategic one (category_id).
  const routine = categoryTaxonomyForKpiType(kpiType) === "routine";
  const parsedRank = parseRankingNumber(rankingNumber);
  const generatedRankingCode = parsedRank.ok
    ? buildKpiRankingCode({
        kpiType,
        categoryId: routine ? null : categoryId,
        routineCategoryId: routine ? routineCategoryId : null,
        rankingNumber: parsedRank.value,
        categories,
        kpiTypes,
      })
    : null;
  const rankingError = !parsedRank.ok
    ? "Ranking number must be a positive whole number."
    : parsedRank.value != null && !generatedRankingCode
      ? "Select a category to generate the KPI ranking, or clear the ranking number."
      : null;
  const activeCategoryId = routine ? routineCategoryId : categoryId;
  const suggestedNext = activeCategoryId
    ? nextRankingNumber(existingKpis, {
        kpiType,
        categoryId: routine ? null : categoryId,
        routineCategoryId: routine ? routineCategoryId : null,
      })
    : null;
  const duplicateKpi = generatedRankingCode
    ? findDuplicateRankingKpi(existingKpis, generatedRankingCode)
    : null;

  const valid =
    name.trim().length > 1 &&
    !targetError &&
    !rankingError &&
    !edpexIndicatorCodeError(edpex.edpexIndicatorCode, edpex.edpexAreaId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add KPI"
      size="lg"
      gutter="roomy"
      subtitle="Define the indicator and, optionally, its targets; configure calculation logic and sub-KPIs next."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid || submitting}
            onClick={() =>
              onCreate({
                name: name.trim(),
                categoryId: routine ? null : categoryId || null,
                routineCategoryId: routine ? routineCategoryId || null : null,
                kpiType,
                rankingCode: generatedRankingCode,
                rankingNumber: parsedRank.ok ? parsedRank.value : null,
                weight,
                unit,
                edpexTopicId: edpex.edpexTopicId || null,
                edpexAreaId: edpex.edpexAreaId || null,
                edpexIndicatorCode: edpex.edpexIndicatorCode.trim() || null,
                fiveYearTarget,
                annualTargets: yearTargets.filter(
                  (t): t is { yearNo: number; targetValue: number } => t.targetValue != null,
                ),
              })
            }
          >
            {submitting ? "Creating…" : "Create KPI"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-lg">
        <div className="grid grid-cols-1 items-start gap-lg sm:grid-cols-2">
          <Field label="KPI Name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Clinical Placement Rate"
            />
          </Field>
          <Field label="KPI Type">
            <Select
              value={kpiType}
              onChange={(e) => setKpiType(e.target.value as KpiType)}
            >
              {(kpiTypes.length > 0 ? kpiTypes : KPI_TYPES).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Category"
            hint={routine ? "Enabled when KPI Type is Strategic or Operational." : undefined}
          >
            <Select
              value={routine ? "" : categoryId}
              disabled={routine}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Uncategorised</option>
              {strategicCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Routine Category"
            hint={
              !routine
                ? "Enabled when KPI Type is Routine."
                : routineCategories.length === 0
                  ? "No routine categories in this set — add one under Manage Categories."
                  : undefined
            }
          >
            <Select
              value={routine ? routineCategoryId : ""}
              disabled={!routine}
              onChange={(e) => setRoutineCategoryId(e.target.value)}
            >
              <option value="">Uncategorised</option>
              {routineCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Ranking Number"
            hint={suggestedNext ? `Next available in this category: ${suggestedNext}` : undefined}
          >
            <Input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={rankingNumber}
              placeholder={suggestedNext ? String(suggestedNext) : "e.g. 1"}
              onChange={(e) => setRankingNumber(e.target.value)}
            />
            {rankingError && (
              <p role="alert" className="text-caption-sm text-error">
                {rankingError}
              </p>
            )}
          </Field>
          <Field
            label="KPI Ranking"
            hint={
              generatedRankingCode
                ? "Auto-generated from KPI type, category, and ranking number."
                : "Select a category and enter a ranking number to generate."
            }
          >
            <Input
              value={generatedRankingCode ?? ""}
              readOnly
              placeholder="e.g. K1-1"
              className="font-sans font-medium tabular-nums tracking-wide bg-surface-soft text-on-surface"
            />
            {duplicateKpi && generatedRankingCode && (
              <p className="text-caption-sm text-warning mt-tiny">
                {generatedRankingCode} is already used by &quot;{duplicateKpi.name}&quot; in this set.
              </p>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-1 items-start gap-lg sm:grid-cols-2 md:grid-cols-3">
          <Field label="Weight (%)">
            <Input
              type="number"
              min={0}
              max={100}
              value={weight}
              onChange={(e) => setWeight(Number(e.target.value))}
            />
          </Field>
          <Field label="Unit">
            <UnitSelect value={unit} onChange={setUnit} />
          </Field>
          <EdpexSelects
            catalog={edpexCatalog.data ?? []}
            value={edpex}
            onChange={setEdpex}
          />
        </div>
        <fieldset className="flex flex-col gap-sm">
          <legend className="text-label-md mb-sm">
            Targets <span className="text-mute">(optional)</span>
          </legend>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-sm">
            <Field label="5-Yr">
              <Input
                inputMode="decimal"
                aria-label="5-Year Target"
                value={fiveYear}
                onChange={(e) => setFiveYear(e.target.value)}
              />
            </Field>
            {years.map((v, i) => (
              <Field key={i} label={`Y${i + 1}${startYear ? ` (${startYear + i})` : ""}`}>
                <Input
                  inputMode="decimal"
                  aria-label={`Year ${i + 1} target`}
                  value={v}
                  onChange={(e) =>
                    setYears((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))
                  }
                />
              </Field>
            ))}
          </div>
          {targetError ? (
            <p role="alert" className="text-caption-sm text-error">
              {targetError}
            </p>
          ) : (
            <p className="text-caption-sm text-mute">
              Each year&apos;s target must not exceed the 5-Year Target.
            </p>
          )}
        </fieldset>
      </div>
    </Modal>
  );
}
