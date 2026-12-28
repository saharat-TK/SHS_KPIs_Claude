import type {
  AcademicCatalog,
  ContinuousDataTablePayload,
  EdpexTopic,
  Committee,
  CommitteeMembership,
  DataSource,
  DataSourceCellValue,
  DataSourceColumn,
  DataSourceColumnType,
  DataSourceEntry,
  DataSourceLink,
  DataSourceLinkMapping,
  DataSourcePeriodGrain,
  DataSourceStatus,
  FacultyMember,
  FacultyRecord,
  Formula,
  FormulaVersion,
  FormulaRecord,
  FormulaVersionRecord,
  AnnualTarget,
  ApprovalAction,
  ApprovalEvent,
  Kpi,
  KpiCategoryRecord,
  KpiSeriesCandidate,
  KpiSeriesHistory,
  KpiSeriesMember,
  KpiTypeRecord,
  LibraryKpi,
  LibraryMetric,
  Measurement,
  Metric,
  PerfKpiApproval,
  PerformanceRecord,
  PerformancePeriod,
  PerformanceStatus,
  PerfKpi,
  PerfKpiSource,
  PerfMetric,
  QuarterProgress,
  StrategicSet,
  StrategicSetStatus,
  UnitRecord,
} from "@/lib/types";
import type { CommitteeUsage } from "@/lib/kpi/committee";
import type { KpiBatchRow } from "@/lib/kpi/kpiBatch";
import type { DataSourceDeleteMode, DataSourceDeleteResult } from "@/lib/kpi/dataSources";
import { delay, getDB, uid } from "./store";
import { BASE_PATH } from "@/lib/basePath";

const rawFetch = globalThis.fetch;
function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof input === "string" && input.startsWith("/api")) {
    return rawFetch(`${BASE_PATH}${input}`, init);
  }
  return rawFetch(input, init);
}

// Shared helper for the DB-backed KPI-management repos: throw the API's error
// message (so mutation error toasts are meaningful) instead of a generic string.
async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || fallback);
  }
  return res.json();
}

// ── The repository layer: the single seam between UI and data source. ────────
// Every function is async and returns plain data. Phase 2 reimplements the
// bodies against Firebase/Supabase/Postgres; hooks and components are untouched.

// Committees — real MySQL-backed (shs_kpis_claude.committees). The id is a
// readable slug minted server-side ("cmt-curriculum"), so a newly created
// committee can immediately be referenced by committee_memberships.committee_id.
// Uses jsonOrThrow so the delete-blocked 409 explains itself in the error toast.
export const committeesRepo = {
  list: async (): Promise<Committee[]> =>
    jsonOrThrow(await fetch("/api/committees"), "Failed to load committees"),
  get: async (id: string): Promise<Committee> =>
    jsonOrThrow(await fetch(`/api/committees/${id}`), "Failed to load committee"),
  // `faculty` is optional: the route defaults it to the school name.
  create: async (
    input: Omit<Committee, "id" | "faculty"> & { faculty?: string },
  ): Promise<Committee> =>
    jsonOrThrow(
      await fetch("/api/committees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create committee",
    ),
  update: async (id: string, patch: Partial<Omit<Committee, "id">>): Promise<Committee> =>
    jsonOrThrow(
      await fetch(`/api/committees/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update committee",
    ),
  remove: async (id: string): Promise<{ id: string }> =>
    jsonOrThrow(
      await fetch(`/api/committees/${id}`, { method: "DELETE" }),
      "Failed to delete committee",
    ),
  usage: async (id: string): Promise<CommitteeUsage> =>
    jsonOrThrow(
      await fetch(`/api/committees/${id}/usage`),
      "Failed to load committee usage",
    ),
};

// Faculty --------------------------------------------------------------------
export const facultyRepo = {
  list: () => delay(getDB().faculty),
  create: async (input: Omit<FacultyMember, "id">) => {
    const member: FacultyMember = { ...input, id: uid("fac") };
    getDB().faculty.push(member);
    return delay(member);
  },
  update: async (id: string, patch: Partial<FacultyMember>) => {
    const db = getDB();
    const idx = db.faculty.findIndex((f) => f.id === id);
    if (idx === -1) throw new Error("Faculty member not found");
    db.faculty[idx] = { ...db.faculty[idx], ...patch, id };
    return delay(db.faculty[idx]);
  },
  remove: async (id: string) => {
    const db = getDB();
    db.faculty = db.faculty.filter((f) => f.id !== id);
    return delay({ id });
  },
};

// Faculty records — real MySQL-backed (shs_kpis_claude.faculty). Parallel to,
// not a replacement for, facultyRepo above: the remaining mock-data pages
// (faculty/export) keep using facultyRepo. Anything that writes a faculty id
// into MySQL — committee memberships, a committee's head_id — must source it
// from here, since facultyRepo's ids are generated and exist only in memory.
export const facultyRecordsRepo = {
  list: async (): Promise<FacultyRecord[]> => {
    const res = await fetch("/api/faculty");
    if (!res.ok) throw new Error("Failed to load faculty");
    return res.json();
  },
  create: async (input: Omit<FacultyRecord, "id">): Promise<FacultyRecord> => {
    const res = await fetch("/api/faculty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error("Failed to create faculty member");
    return res.json();
  },
  update: async (
    id: string,
    patch: Partial<FacultyRecord>,
  ): Promise<FacultyRecord> => {
    const res = await fetch(`/api/faculty/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("Failed to update faculty member");
    return res.json();
  },
  remove: async (id: string): Promise<{ id: string }> => {
    const res = await fetch(`/api/faculty/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to remove faculty member");
    return res.json();
  },
};

// Committee memberships — real MySQL-backed (shs_kpis_claude.committee_memberships),
// joined with faculty/committees for display. Used by the read-only Faculty
// Roster page (app/(app)/faculty/page.tsx) and the assign/edit UI on the
// Committees page (app/(app)/committee/page.tsx).
export const committeeMembershipsRepo = {
  list: async (): Promise<CommitteeMembership[]> => {
    const res = await fetch("/api/committee-memberships");
    if (!res.ok) throw new Error("Failed to load committee memberships");
    return res.json();
  },
  create: async (input: {
    facultyId: string;
    committeeId: string;
    position: CommitteeMembership["position"];
    kpiFocus: string;
  }): Promise<CommitteeMembership> => {
    const res = await fetch("/api/committee-memberships", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error("Failed to create membership");
    return res.json();
  },
  update: async (
    facultyId: string,
    committeeId: string,
    patch: { position?: CommitteeMembership["position"]; kpiFocus?: string },
  ): Promise<CommitteeMembership> => {
    const res = await fetch(`/api/committee-memberships/${facultyId}/${committeeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("Failed to update membership");
    return res.json();
  },
  remove: async (
    facultyId: string,
    committeeId: string,
  ): Promise<{ facultyId: string; committeeId: string }> => {
    const res = await fetch(`/api/committee-memberships/${facultyId}/${committeeId}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to remove membership");
    return res.json();
  },
};

// KPI categories — real MySQL-backed (shs_kpis_claude.kpi_categories), user-
// managed via the "Manage Categories" modal on the KPI Management page.
// Fetch-based like facultyRecordsRepo. Note: deletion of an in-use category is
// blocked in the UI against the in-memory KPIs, since KPIs aren't in MySQL yet.
export const kpiCategoriesRepo = {
  list: async (setId?: number): Promise<KpiCategoryRecord[]> => {
    const res = await fetch(
      setId == null ? "/api/kpi-categories" : `/api/kpi-categories?setId=${setId}`,
    );
    if (!res.ok) throw new Error("Failed to load categories");
    return res.json();
  },
  create: async (input: {
    setId?: number;
    label: string;
    description?: string;
    sortOrder?: number;
    kpiType?: string;
  }): Promise<KpiCategoryRecord> => {
    const res = await fetch("/api/kpi-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: input.label,
        description: input.description,
        sortOrder: input.sortOrder,
        setId: input.setId,
        kpiType: input.kpiType,
      }),
    });
    if (!res.ok) throw new Error("Failed to create category");
    return res.json();
  },
  update: async (
    id: string,
    patch: { label?: string; description?: string; sortOrder?: number; kpiType?: string },
  ): Promise<KpiCategoryRecord> => {
    const res = await fetch(`/api/kpi-categories/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("Failed to update category");
    return res.json();
  },
  remove: async (id: string): Promise<{ id: string }> => {
    const res = await fetch(`/api/kpi-categories/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to remove category");
    return res.json();
  },
  reorder: async (order: string[]): Promise<KpiCategoryRecord[]> => {
    const res = await fetch("/api/kpi-categories/reorder", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order }),
    });
    if (!res.ok) throw new Error("Failed to reorder categories");
    return res.json();
  },
};

// KPI types — MySQL-backed reference list (shs_kpis_claude.kpi_type). Read-only:
// the three rows are seeded by migration and there is no UI to edit them.
export const kpiTypesRepo = {
  list: async (opts?: { forCategories?: boolean }): Promise<KpiTypeRecord[]> =>
    jsonOrThrow(
      await fetch(opts?.forCategories ? "/api/kpi-types?forCategories=1" : "/api/kpi-types"),
      "Failed to load KPI types",
    ),
};

// Units — real MySQL-backed (shs_kpis_claude.units), admin-managed reference
// list of measurement units. Uses jsonOrThrow so the API's error text (e.g. the
// duplicate-name 409) surfaces in the error toast.
export const unitsRepo = {
  list: async (): Promise<UnitRecord[]> =>
    jsonOrThrow(await fetch("/api/units"), "Failed to load units"),
  create: async (input: {
    unitNameTh: string;
    unitNameEn: string;
    description?: string;
  }): Promise<UnitRecord> =>
    jsonOrThrow(
      await fetch("/api/units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create unit",
    ),
  update: async (
    id: number,
    patch: { unitNameTh?: string; unitNameEn?: string; description?: string },
  ): Promise<UnitRecord> =>
    jsonOrThrow(
      await fetch(`/api/units/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update unit",
    ),
  remove: async (id: number): Promise<{ id: number }> =>
    jsonOrThrow(await fetch(`/api/units/${id}`, { method: "DELETE" }), "Failed to remove unit"),
};

// EdPEx topics / areas (admin-managed, /admin/edpex) ---------------------------
// Ids carry "." and Thai ("7.1ข"), so they are always URL-encoded in paths.
const jsonPost = (body: unknown) => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export const edpexRepo = {
  list: async (): Promise<EdpexTopic[]> =>
    jsonOrThrow(await fetch("/api/edpex"), "Failed to load EdPEx topics"),
  createTopic: async (input: { id: string; name: string }) =>
    jsonOrThrow(
      await fetch("/api/edpex/topics", { method: "POST", ...jsonPost(input) }),
      "Failed to add EdPEx topic",
    ),
  updateTopic: async (id: string, patch: { name?: string; sortOrder?: number }) =>
    jsonOrThrow(
      await fetch(`/api/edpex/topics/${encodeURIComponent(id)}`, {
        method: "PATCH",
        ...jsonPost(patch),
      }),
      "Failed to update EdPEx topic",
    ),
  removeTopic: async (id: string) =>
    jsonOrThrow(
      await fetch(`/api/edpex/topics/${encodeURIComponent(id)}`, { method: "DELETE" }),
      "Failed to delete EdPEx topic",
    ),
  createArea: async (input: { topicId: string; code: string; name: string }) =>
    jsonOrThrow(
      await fetch("/api/edpex/areas", { method: "POST", ...jsonPost(input) }),
      "Failed to add EdPEx area",
    ),
  updateArea: async (id: string, patch: { name?: string; sortOrder?: number }) =>
    jsonOrThrow(
      await fetch(`/api/edpex/areas/${encodeURIComponent(id)}`, {
        method: "PATCH",
        ...jsonPost(patch),
      }),
      "Failed to update EdPEx area",
    ),
  removeArea: async (id: string) =>
    jsonOrThrow(
      await fetch(`/api/edpex/areas/${encodeURIComponent(id)}`, { method: "DELETE" }),
      "Failed to delete EdPEx area",
    ),
};

// KPIs -----------------------------------------------------------------------
export const kpisRepo = {
  list: () => delay(getDB().kpis),
  get: (id: string) => delay(getDB().kpis.find((k) => k.id === id) ?? null),
  create: async (input: Omit<Kpi, "id">) => {
    const kpi: Kpi = { ...input, id: uid("kpi") };
    getDB().kpis.push(kpi);
    return delay(kpi);
  },
  update: async (id: string, patch: Partial<Kpi>) => {
    const db = getDB();
    const idx = db.kpis.findIndex((k) => k.id === id);
    if (idx === -1) throw new Error("KPI not found");
    db.kpis[idx] = { ...db.kpis[idx], ...patch, id };
    return delay(db.kpis[idx]);
  },
  remove: async (id: string) => {
    const db = getDB();
    db.kpis = db.kpis.filter((k) => k.id !== id);
    return delay({ id });
  },
};

// Metrics --------------------------------------------------------------------
export const metricsRepo = {
  list: () => delay(getDB().metrics),
  listByKpi: (kpiId: string) =>
    delay(getDB().metrics.filter((m) => m.kpiId === kpiId)),
  create: async (input: Omit<Metric, "id">) => {
    const metric: Metric = { ...input, id: uid("metric") };
    getDB().metrics.push(metric);
    return delay(metric);
  },
  update: async (id: string, patch: Partial<Metric>) => {
    const db = getDB();
    const idx = db.metrics.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error("Metric not found");
    db.metrics[idx] = { ...db.metrics[idx], ...patch, id };
    return delay(db.metrics[idx]);
  },
  remove: async (id: string) => {
    const db = getDB();
    db.metrics = db.metrics.filter((m) => m.id !== id);
    return delay({ id });
  },
};

// Formulas — real MySQL-backed (shs_kpis_claude.formula / formula_variable /
// formula_version). Used by the migrated Formula Builder + Version History and
// by the library KPI calculation-logic picker. Numeric BIGINT ids.
export const formulasRepo = {
  list: async (): Promise<FormulaRecord[]> =>
    jsonOrThrow(await fetch("/api/formulas"), "Failed to load formulas"),
  get: async (id: number): Promise<FormulaRecord> =>
    jsonOrThrow(await fetch(`/api/formulas/${id}`), "Failed to load formula"),
  allVersions: async (): Promise<FormulaVersionRecord[]> =>
    jsonOrThrow(await fetch("/api/formulas/versions"), "Failed to load versions"),
  create: async (input: {
    name: string;
    expression: string;
    variables?: { symbol: string; label: string; source?: string }[];
    author?: string;
    changeNote?: string;
  }): Promise<FormulaRecord> =>
    jsonOrThrow(
      await fetch("/api/formulas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create formula",
    ),
  save: async (
    id: number,
    expression: string,
    author: string,
    changeNote: string,
  ): Promise<FormulaRecord> =>
    jsonOrThrow(
      await fetch(`/api/formulas/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression, author, changeNote }),
      }),
      "Failed to save formula",
    ),
  revert: async (
    formulaId: number,
    versionId: number,
    author: string,
  ): Promise<FormulaRecord> =>
    jsonOrThrow(
      await fetch(`/api/formulas/${formulaId}/revert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId, author }),
      }),
      "Failed to revert formula",
    ),
};

// Measurements ---------------------------------------------------------------
export const measurementsRepo = {
  list: () => delay(getDB().measurements),
  byTarget: (targetId: string) =>
    delay(getDB().measurements.filter((m) => m.targetId === targetId)),
};

// ── KPI Management — Strategic Sets (DB-backed) ─────────────────────────────
// Real MySQL-backed (shs_kpis_claude.strategic_set + library_*). The versioned
// 5-Year Strategic Set templates edited from the admin-only KPIs Library.
export const strategicSetsRepo = {
  list: async (): Promise<StrategicSet[]> =>
    jsonOrThrow(await fetch("/api/strategic-sets"), "Failed to load strategic sets"),
  get: async (id: number): Promise<StrategicSet> =>
    jsonOrThrow(await fetch(`/api/strategic-sets/${id}`), "Failed to load strategic set"),
  create: async (input: {
    name: string;
    description?: string;
    startYear: number;
    cloneFromSetId?: number;
    cloneMode?: "categories" | "all";
  }): Promise<StrategicSet> =>
    jsonOrThrow(
      await fetch("/api/strategic-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create strategic set",
    ),
  update: async (
    id: number,
    patch: {
      name?: string;
      description?: string;
      status?: StrategicSetStatus;
      startYear?: number;
    },
  ): Promise<StrategicSet> =>
    jsonOrThrow(
      await fetch(`/api/strategic-sets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update strategic set",
    ),
  remove: async (id: number): Promise<{ id: number }> =>
    jsonOrThrow(
      await fetch(`/api/strategic-sets/${id}`, { method: "DELETE" }),
      "Failed to delete strategic set",
    ),
};

// ── KPI Management — Library KPIs (DB-backed) ───────────────────────────────
export const libraryKpisRepo = {
  listBySet: async (
    setId: number,
    opts: { withTargets?: boolean } = {},
  ): Promise<LibraryKpi[]> =>
    jsonOrThrow(
      await fetch(
        `/api/library-kpis?setId=${setId}${opts.withTargets ? "&include=targets" : ""}`,
      ),
      "Failed to load KPIs",
    ),
  get: async (id: number): Promise<LibraryKpi> =>
    jsonOrThrow(await fetch(`/api/library-kpis/${id}`), "Failed to load KPI"),
  create: async (input: Partial<LibraryKpi> & { setId: number; name: string }): Promise<LibraryKpi> =>
    jsonOrThrow(
      await fetch("/api/library-kpis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create KPI",
    ),
  /** Batch Edit's save: only the changed rows, each with its KPI id. */
  bulkUpdate: async (
    setId: number,
    rows: (KpiBatchRow & { id: number })[],
  ): Promise<{ updated: number }> =>
    jsonOrThrow(
      await fetch("/api/library-kpis/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId, rows }),
      }),
      "Failed to update KPIs",
    ),
  bulkCreate: async (setId: number, rows: KpiBatchRow[]): Promise<{ inserted: number }> =>
    jsonOrThrow(
      await fetch("/api/library-kpis/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId, rows }),
      }),
      "Failed to create KPIs",
    ),
  update: async (id: number, patch: Partial<LibraryKpi>): Promise<LibraryKpi> =>
    jsonOrThrow(
      await fetch(`/api/library-kpis/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update KPI",
    ),
  remove: async (id: number): Promise<{ id: number }> =>
    jsonOrThrow(await fetch(`/api/library-kpis/${id}`, { method: "DELETE" }), "Failed to delete KPI"),
  saveTargets: async (id: number, targets: AnnualTarget[]): Promise<AnnualTarget[]> =>
    jsonOrThrow(
      await fetch(`/api/library-kpis/${id}/targets`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targets }),
      }),
      "Failed to save targets",
    ),
  updateSeries: async (
    id: number,
    seriesId: string,
  ): Promise<{ id: number; seriesId: string }> =>
    jsonOrThrow(
      await fetch(`/api/library-kpis/${id}/series`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seriesId }),
      }),
      "Failed to update KPI continuity",
    ),
};

export const kpiSeriesRepo = {
  members: async (seriesId: string): Promise<KpiSeriesMember[]> =>
    jsonOrThrow(
      await fetch(`/api/kpi-series/${encodeURIComponent(seriesId)}/members`),
      "Failed to load linked KPIs",
    ),
  candidates: async (excludeSetId: number): Promise<KpiSeriesCandidate[]> =>
    jsonOrThrow(
      await fetch(`/api/kpi-series/candidates?excludeSetId=${excludeSetId}`),
      "Failed to load linkable KPIs",
    ),
  history: async (seriesId: string): Promise<KpiSeriesHistory> =>
    jsonOrThrow(
      await fetch(`/api/kpi-series/${encodeURIComponent(seriesId)}/history`),
      "Failed to load KPI history across sets",
    ),
};

export const dataTableRepo = {
  continuous: async (): Promise<ContinuousDataTablePayload> =>
    jsonOrThrow(
      await fetch("/api/data-table/continuous"),
      "Failed to load continuous data table",
    ),
};

// ── KPI Management — Library Metrics (sub-KPIs, DB-backed) ───────────────────
export const libraryMetricsRepo = {
  listByKpi: async (kpiId: number): Promise<LibraryMetric[]> =>
    jsonOrThrow(await fetch(`/api/library-metrics?kpiId=${kpiId}`), "Failed to load metrics"),
  get: async (id: number): Promise<LibraryMetric> =>
    jsonOrThrow(await fetch(`/api/library-metrics/${id}`), "Failed to load metric"),
  create: async (input: Partial<LibraryMetric> & { kpiId: number; name: string }): Promise<LibraryMetric> =>
    jsonOrThrow(
      await fetch("/api/library-metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create metric",
    ),
  update: async (id: number, patch: Partial<LibraryMetric>): Promise<LibraryMetric> =>
    jsonOrThrow(
      await fetch(`/api/library-metrics/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update metric",
    ),
  remove: async (id: number): Promise<{ id: number }> =>
    jsonOrThrow(await fetch(`/api/library-metrics/${id}`, { method: "DELETE" }), "Failed to delete metric"),
  saveTargets: async (id: number, targets: AnnualTarget[]): Promise<AnnualTarget[]> =>
    jsonOrThrow(
      await fetch(`/api/library-metrics/${id}/targets`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targets }),
      }),
      "Failed to save targets",
    ),
};

// ── KPI Management — Performance records (activated snapshots, DB-backed) ─────
export const performanceRecordsRepo = {
  list: async (): Promise<PerformanceRecord[]> =>
    jsonOrThrow(await fetch("/api/performance-records"), "Failed to load performance records"),
  get: async (id: number): Promise<PerformanceRecord> =>
    jsonOrThrow(await fetch(`/api/performance-records/${id}`), "Failed to load performance record"),
  activate: async (input: {
    sourceSetId: number;
    name?: string;
    activatedBy?: string;
  }): Promise<PerformanceRecord> =>
    jsonOrThrow(
      await fetch("/api/performance-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to activate performance record",
    ),
  update: async (
    id: number,
    patch: { name?: string; status?: PerformanceStatus; isHidden?: boolean },
  ): Promise<PerformanceRecord> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update performance record",
    ),
  remove: async (id: number): Promise<{ id: number }> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}`, { method: "DELETE" }),
      "Failed to delete performance record",
    ),
  sync: async (id: number): Promise<PerformanceRecord> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}/sync`, { method: "POST" }),
      "Failed to sync performance record",
    ),
  recomputeFromSources: async (
    id: number,
  ): Promise<{ updated: number; skipped: unknown[]; summary: string }> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}/recompute-from-sources`, {
        method: "POST",
      }),
      "Failed to recompute from data sources",
    ),
  periods: async (id: number): Promise<PerformancePeriod[]> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}/periods`),
      "Failed to load recording periods",
    ),
  savePeriods: async (
    id: number,
    periods: { yearNo: number; quarterNo: number; isOpen: boolean }[],
    updatedBy?: string,
  ): Promise<{ periods: PerformancePeriod[]; feedSummary: string | null }> =>
    jsonOrThrow(
      await fetch(`/api/performance-records/${id}/periods`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periods, updatedBy }),
      }),
      "Failed to save recording periods",
    ),
  kpisByRecord: async (recordId: number): Promise<PerfKpi[]> =>
    jsonOrThrow(await fetch(`/api/perf-kpis?recordId=${recordId}`), "Failed to load performance KPIs"),
  getKpi: async (perfKpiId: number): Promise<PerfKpi> =>
    jsonOrThrow(await fetch(`/api/perf-kpis/${perfKpiId}`), "Failed to load performance KPI"),
  metricsByKpi: async (perfKpiId: number): Promise<PerfMetric[]> =>
    jsonOrThrow(await fetch(`/api/perf-metrics?perfKpiId=${perfKpiId}`), "Failed to load performance metrics"),
  /** Every sub-KPI in the record, each carrying its perfKpiId. */
  metricsByRecord: async (recordId: number): Promise<PerfMetric[]> =>
    jsonOrThrow(await fetch(`/api/perf-metrics?recordId=${recordId}`), "Failed to load performance metrics"),
  sourcesByKpi: async (perfKpiId: number): Promise<PerfKpiSource[]> =>
    jsonOrThrow(
      await fetch(`/api/perf-kpis/${perfKpiId}/sources`),
      "Failed to load linked data sources",
    ),
  saveKpiProgress: async (
    perfKpiId: number,
    input: {
      yearNo: number;
      quarterNo: number;
      progressValue: number | null;
      variable1Value?: number | null;
      variable2Value?: number | null;
      issue: string;
      solution: string;
    },
  ): Promise<QuarterProgress[]> =>
    jsonOrThrow(
      await fetch(`/api/perf-kpis/${perfKpiId}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to save progress",
    ),
  saveMetricProgress: async (
    perfMetricId: number,
    input: {
      yearNo: number;
      quarterNo: number;
      progressValue: number | null;
      issue: string;
      solution: string;
    },
  ): Promise<QuarterProgress[]> =>
    jsonOrThrow(
      await fetch(`/api/perf-metrics/${perfMetricId}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to save progress",
    ),
};

// ── Performance approval workflow (member → lead → counselor, DB-backed) ─────
// No actor fields here on purpose: the server takes the caller's identity from
// the session cookie, then resolves their committee position and system role
// from the DB against it. Anything the client sent would be ignored.
export interface ApprovalTransitionInput {
  action: ApprovalAction;
  yearNo: number;
  quarterNo: number;
  comment?: string;
}

export const approvalsRepo = {
  // Queue listing: one row per KPI in a record for the given (year, quarter).
  listByRecord: async (
    recordId: number,
    yearNo: number,
    quarterNo: number,
  ): Promise<PerfKpiApproval[]> =>
    jsonOrThrow(
      await fetch(
        `/api/performance-records/${recordId}/approvals?yearNo=${yearNo}&quarterNo=${quarterNo}`,
      ),
      "Failed to load approvals",
    ),
  // A single KPI's approval + event thread for one quarter.
  getForKpi: async (
    perfKpiId: number,
    yearNo: number,
    quarterNo: number,
  ): Promise<{ approval: PerfKpiApproval; events: ApprovalEvent[] }> =>
    jsonOrThrow(
      await fetch(
        `/api/perf-kpis/${perfKpiId}/approval?yearNo=${yearNo}&quarterNo=${quarterNo}`,
      ),
      "Failed to load approval",
    ),
  // Perform a workflow transition (submit / return / forward / approve / reject / reverse).
  transition: async (
    perfKpiId: number,
    input: ApprovalTransitionInput,
  ): Promise<{ approval: PerfKpiApproval; events: ApprovalEvent[] }> =>
    jsonOrThrow(
      await fetch(`/api/perf-kpis/${perfKpiId}/approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to update approval",
    ),
};

// ── KPI Management — Data sources (committee raw data, DB-backed) ────────────
export const dataSourcesRepo = {
  list: async (filter?: { committeeId?: string; status?: DataSourceStatus }): Promise<DataSource[]> => {
    const qs = new URLSearchParams();
    if (filter?.committeeId) qs.set("committeeId", filter.committeeId);
    if (filter?.status) qs.set("status", filter.status);
    const suffix = qs.toString() ? `?${qs}` : "";
    return jsonOrThrow(await fetch(`/api/data-sources${suffix}`), "Failed to load data sources");
  },
  get: async (id: number): Promise<DataSource> =>
    jsonOrThrow(await fetch(`/api/data-sources/${id}`), "Failed to load data source"),
  create: async (input: {
    name: string;
    description?: string;
    committeeId: string;
    periodGrain: DataSourcePeriodGrain;
  }): Promise<DataSource> =>
    jsonOrThrow(
      await fetch("/api/data-sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to create data source",
    ),
  update: async (
    id: number,
    patch: {
      name?: string;
      description?: string | null;
      committeeId?: string;
      periodGrain?: DataSourcePeriodGrain;
      status?: DataSourceStatus;
    },
  ): Promise<DataSource> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update data source",
    ),
  remove: async (
    id: number,
    mode: DataSourceDeleteMode = "all",
    year: number | null = null,
  ): Promise<DataSourceDeleteResult> => {
    const qs = new URLSearchParams({ mode });
    if (year != null) qs.set("year", String(year));
    return jsonOrThrow(
      await fetch(`/api/data-sources/${id}?${qs}`, { method: "DELETE" }),
      "Failed to delete data source",
    );
  },

  columns: async (id: number): Promise<DataSourceColumn[]> =>
    jsonOrThrow(await fetch(`/api/data-sources/${id}/columns`), "Failed to load columns"),
  saveColumns: async (
    id: number,
    columns: DataSourceColumnInput[],
  ): Promise<DataSourceColumn[]> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}/columns`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columns }),
      }),
      "Failed to save columns",
    ),

  entries: async (
    id: number,
    filter?: { year?: number; quarter?: number },
  ): Promise<DataSourceEntry[]> => {
    const qs = new URLSearchParams();
    if (filter?.year) qs.set("year", String(filter.year));
    if (filter?.quarter) qs.set("quarter", String(filter.quarter));
    const suffix = qs.toString() ? `?${qs}` : "";
    return jsonOrThrow(
      await fetch(`/api/data-sources/${id}/entries${suffix}`),
      "Failed to load entries",
    );
  },
  createEntry: async (id: number, input: DataSourceEntryInput): Promise<DataSourceEntry> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to record entry",
    ),
  // One request for a whole CSV import: the route inserts every row and re-feeds
  // the KPIs once, which looping createEntry cannot do.
  bulkCreateEntries: async (
    id: number,
    input: DataSourceBulkEntryInput,
  ): Promise<{ inserted: number; incomplete: number }> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}/entries/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to import entries",
    ),
  /** Save one multi-input entry as a whole: rows with an id update, rows
   *  without insert, and `originalIds` missing from `rows` are removed. An empty
   *  `rows` deletes the entry. One transaction, one KPI re-feed. */
  saveEntryGroup: async (
    id: number,
    input: DataSourceEntryGroupInput,
  ): Promise<{ updated: number; inserted: number; removed: number }> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}/entries/group`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to save entry",
    ),
  updateEntry: async (
    entryId: number,
    input: Partial<DataSourceEntryInput> & { allowIncomplete?: boolean },
  ): Promise<DataSourceEntry> =>
    jsonOrThrow(
      await fetch(`/api/data-source-entries/${entryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to update entry",
    ),
  removeEntry: async (entryId: number): Promise<{ id: number }> =>
    jsonOrThrow(
      await fetch(`/api/data-source-entries/${entryId}`, { method: "DELETE" }),
      "Failed to delete entry",
    ),

  links: async (id: number): Promise<DataSourceLink[]> =>
    jsonOrThrow(await fetch(`/api/data-sources/${id}/links`), "Failed to load links"),
  createLink: async (id: number, input: DataSourceLinkInput): Promise<LinkWriteResult> =>
    jsonOrThrow(
      await fetch(`/api/data-sources/${id}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      "Failed to link data source",
    ),
  updateLink: async (
    linkId: number,
    patch: { mappings?: DataSourceLinkMapping[]; note?: string | null },
  ): Promise<LinkWriteResult> =>
    jsonOrThrow(
      await fetch(`/api/data-source-links/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
      "Failed to update link",
    ),
  removeLink: async (linkId: number): Promise<{ id: number }> =>
    jsonOrThrow(
      await fetch(`/api/data-source-links/${linkId}`, { method: "DELETE" }),
      "Failed to remove link",
    ),
};

/** A column as sent to saveColumns: `id` present = keep (and keep its col_key). */
export interface DataSourceColumnInput {
  id?: number;
  colKey?: string;
  label: string;
  dataType: DataSourceColumnType;
  unit?: string | null;
  options?: string[] | null;
  formula?: string | null;
  isRequired?: boolean;
  /** "Ref by" target as an index into the same array (see the columns route). */
  refIndex?: number | null;
  isMultiple?: boolean;
  autoFill?: "share" | null;
}

/** Writing a link immediately recomputes what it feeds; `feed` is that outcome,
 *  already summarised by describeOutcome for the toast. */
export interface LinkWriteResult extends DataSourceLink {
  feed?: string;
}

/** One shared shape for creating a link, so the route body, the repo and the
 *  hook cannot drift apart. */
export interface DataSourceLinkInput {
  libraryKpiId?: number;
  libraryMetricId?: number;
  mappings?: DataSourceLinkMapping[];
  note?: string;
}

export interface DataSourceEntryInput {
  year: number;
  quarter: number | null;
  values: Record<string, DataSourceCellValue>;
  note?: string | null;
}

/** A CSV import. The actor is carried once for the batch rather than repeated on
 *  every row — one upload is one person's action. */
export interface DataSourceBulkEntryInput {
  /** Accept rows with an empty required cell, stored as incomplete (no KPI counts
   *  them until they are filled in). Without it the route rejects them. */
  allowIncomplete?: boolean;
  rows: {
    year: number;
    quarter: number | null;
    values: Record<string, DataSourceCellValue>;
    note?: string | null;
  }[];
}

/** An edited multi-input entry: its original row ids and the rows to leave in
 *  its place. See dataSourcesRepo.saveEntryGroup. */
export interface DataSourceEntryGroupInput {
  /** Same opt-in as DataSourceBulkEntryInput.allowIncomplete. */
  allowIncomplete?: boolean;
  originalIds: number[];
  rows: (DataSourceEntryInput & { id?: number })[];
}

export type {
  Committee,
  FacultyMember,
  Formula,
  FormulaVersion,
  FormulaRecord,
  FormulaVersionRecord,
  Kpi,
  KpiCategoryRecord,
  Measurement,
  Metric,
};

// Academic catalog — MySQL-backed reference data for the program/curriculum
// pickers and the KPI library's metric batch presets.
export const academicCatalogRepo = {
  get: async (): Promise<AcademicCatalog> =>
    jsonOrThrow(await fetch("/api/academic-catalog"), "Failed to load academic catalog"),
};
