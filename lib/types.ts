// ── Shared domain types for the Health Sciences KPI system ──────────────────

export type Role = "admin" | "reviewer" | "committee" | "viewer";

// KPI categories are now user-managed and DB-backed (table `kpi_categories`,
// exposed via /api/kpi-categories). `category` on a KPI is the stable category
// id (slug). The union was promoted to a plain string once categories became
// editable data rather than a fixed set.
export type KpiCategory = string;

export interface KpiCategoryRecord {
  id: string; // stable, globally-unique slug, e.g. "student_success"
  setId?: number | null; // owning strategic set (null = legacy/global)
  kpiType: string; // which taxonomy: "strategic" | "routine" (see kpi_type table)
  label: string; // display name (DB column `name`, aliased on read)
  description?: string;
  sortOrder: number;
}

// Admin-managed KPI type (shs_kpis_claude.kpi_type). Backs the "KPI Type"
// dropdown and, via `appliesToCategories`, the category taxonomy split —
// Operational is a KPI-only type, so a category is Strategic or Routine.
export interface KpiTypeRecord {
  id: string; // "strategic" | "operational" | "routine"
  kpiTypeName: string; // display label, e.g. "Strategic"
  sortOrder: number;
  appliesToCategories: boolean;
}

// Admin-managed measurement unit for KPIs/metrics (shs_kpis_claude.units).
export interface UnitRecord {
  id: number;
  unitNameTh: string;
  unitNameEn: string;
  description: string | null;
}

// Canonical default set — mirrors the seed rows in
// schema/SHS_KPI_Category_schema.sql. Used as a loading/offline fallback so the
// category tabs never render empty before the DB query resolves.
export const KPI_CATEGORIES: { id: string; label: string }[] = [
  { id: "student_success", label: "Student Success" },
  { id: "faculty_excellence", label: "Faculty Excellence" },
  { id: "research_output", label: "Research Output" },
  { id: "operational_efficiency", label: "Operational Efficiency" },
  { id: "financial_health", label: "Financial Health" },
];

export type EntityStatus = "active" | "inactive" | "draft";

export type KpiCalculationType =
  | "weighted_sum"
  | "simple_average"
  | "percent_of_total"
  | "ratio_of_total"
  | "combined_percent"
  | "combined_ratio"
  | "custom_formula";

export const KPI_CALCULATION_TYPES: {
  id: KpiCalculationType;
  label: string;
  hint: string;
}[] = [
  {
    id: "weighted_sum",
    label: "Weighted Sum of sub-KPIs",
    hint: "Sub-KPI values combined by their weights",
  },
  {
    id: "simple_average",
    label: "Simple average",
    hint: "Unweighted mean of sub-KPIs",
  },
  {
    id: "percent_of_total",
    label: "Percent of total",
    hint: "Sum of sub-KPI progress ÷ sum of their targets × 100",
  },
  {
    id: "ratio_of_total",
    label: "Ratio of total",
    hint: "Sum of sub-KPI progress ÷ sum of their targets",
  },
  // For sub-KPIs that are themselves fractions. Percentages don't add, so the
  // *_of_total pair above is meaningless on them — these pool what each sub-KPI
  // actually divided instead. See rollupParts in lib/kpi/performance.ts.
  {
    id: "combined_percent",
    label: "Combined percentage",
    hint: "Sum of sub-KPI numerators ÷ sum of their denominators × 100",
  },
  {
    id: "combined_ratio",
    label: "Combined ratio",
    hint: "Sum of sub-KPI numerators ÷ sum of their denominators",
  },
  {
    id: "custom_formula",
    label: "Custom formula",
    hint: "Evaluated from a linked formula",
  },
];

// Guard for API bodies — the DB column is an ENUM, so an unrecognised value
// would otherwise surface as a raw MySQL error rather than a 400.
export function isCalculationType(v: unknown): v is KpiCalculationType {
  return KPI_CALCULATION_TYPES.some((t) => t.id === v);
}

export interface Committee {
  id: string;
  name: string;
  faculty: string;
  status: EntityStatus;
  headId?: string;
  keyMetric: string;
}

export type Rank =
  | "Professor"
  | "Associate Professor"
  | "Assistant Professor"
  | "Lecturer"
  | "Support Staff";

export const RANKS: Rank[] = [
  "Professor",
  "Associate Professor",
  "Assistant Professor",
  "Lecturer",
  "Support Staff",
];

/** The teaching/research ranks — the default population for a per-head metric,
 *  which is almost never meant to include administrative staff. */
export const ACADEMIC_RANKS: Rank[] = RANKS.filter((r) => r !== "Support Staff");

export type Position =
  | "Counselor"
  | "Committee Lead"
  | "Committee"
  | "Committee and Secretary"
  | "Counselor and Committee Lead";

export interface FacultyMember {
  id: string;
  name: string;
  committeeId: string;
  rank: Rank;
  position: Position;
  kpiFocus: string;
  researchScore: number; // 0-100
  status: EntityStatus;
}

// ── Real MySQL-backed faculty record (shs_kpis_claude.faculty) ──────────────
// Distinct from FacultyMember (the in-memory prototype entity used by
// faculty/management, faculty/export, and committee pages). Person-level
// only — committee membership lives in a separate committee_memberships
// junction table and isn't modeled here yet.
export type Program = "BioMed" | "EnvH" | "OHS" | "PH" | "Sport Science" | "SHS Office";

// faculty.system_role. Since real sign-in replaced the mock personas there is
// no other place an app role could come from, so this is exactly `Role` — the
// alias is kept because it reads better at the DB boundary.
export type SystemRole = Role;

export interface FacultyRecord {
  id: string;
  name: string;
  rank: Rank;
  email: string | null;
  nameTh: string | null;
  program: Program;
  status: EntityStatus;
  systemRole: SystemRole;
}

// The faculty <-> committee bridge (shs_kpis_claude.committee_memberships),
// joined with faculty/committees for display. facultyId/committeeId together
// are the composite key — a membership's identity isn't editable, only its
// position/kpiFocus are.
export interface CommitteeMembership {
  facultyId: string;
  committeeId: string;
  position: Position;
  kpiFocus: string;
  facultyName: string;
  committeeName: string;
}

export interface Thresholds {
  green: number; // >= green => healthy
  amber: number; // >= amber => watch, below => at risk
}

export interface Kpi {
  id: string;
  name: string;
  category: KpiCategory;
  weight: number; // 0-100, relative weight within category
  calculationMethod: string;
  calculationType: KpiCalculationType;
  currentValue: number;
  unit: string; // e.g. "%", "score", "ratio"
  thresholds: Thresholds;
  formulaId?: string;
  committeeIds: string[];
}

export interface Metric {
  // a sub-KPI / measurable component of a KPI
  id: string;
  kpiId: string;
  name: string;
  weight: number;
  calculationMethod: string;
  currentValue: number;
  target: number;
  unit: string;
  dataSource: string;
  assignedCommitteeIds: string[];
}

export interface FormulaVariable {
  symbol: string; // e.g. "G"
  label: string; // e.g. "Graduates"
  source: string; // where the value comes from
}

export interface Formula {
  id: string;
  name: string;
  expression: string; // mathjs-evaluable, uses variable symbols
  variables: FormulaVariable[];
  currentVersion: string; // e.g. "v2.4"
}

export interface FormulaVersion {
  id: string;
  formulaId: string;
  version: string;
  expression: string;
  author: string;
  timestamp: string; // ISO
  changeNote: string;
}

export type MeasurementTarget = "kpi" | "metric";

export interface Measurement {
  id: string;
  targetId: string;
  targetType: MeasurementTarget;
  committeeId: string;
  period: string; // e.g. "2024-Q4"
  value: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Every committee this person belongs to. Used for committee-scoped writes. */
  committeeIds?: string[];
  /** Legacy deterministic primary committee retained for display compatibility. */
  committeeId?: string;
  /** Links the app user to faculty.id so the performance-approval workflow can
   *  resolve this person's committee_memberships.position (member/lead/counselor). */
  facultyId?: string;
}

// ============================================================================
//  KPI Management — DB-backed Library + Performance layers
//  Mirrors schema/SHS_KPI_Management_schema.sql. snake_case columns are aliased
//  to these camelCase fields in the API SELECT_FIELDS. BIGINT ids surface as
//  numbers; FKs into the older string-keyed tables (kpi_categories, committees,
//  faculty) stay strings.
// ============================================================================

export type KpiType = "strategic" | "operational" | "routine";
export type CollectionPeriod = "Q1" | "Q2" | "Q3" | "Q4" | "every_quarter";
export type StrategicSetStatus = "draft" | "active" | "archived";
export type PerformanceStatus = "active" | "inactive" | "completed";

// KPI types are now user-managed and DB-backed (table `kpi_type`, exposed via
// /api/kpi-types). This const mirrors the seed rows and is used as a
// loading/offline fallback so the type dropdowns never render empty — the same
// role KPI_CATEGORIES plays above. `KpiType` stays a union because the badge
// tone maps are keyed on it; unknown ids fall back to a neutral tone.
export const KPI_TYPES: { id: KpiType; label: string }[] = [
  { id: "strategic", label: "Strategic" },
  { id: "operational", label: "Operational" },
  { id: "routine", label: "Routine" },
];

export const COLLECTION_PERIODS: { id: CollectionPeriod; label: string }[] = [
  { id: "Q1", label: "Quarter 1" },
  { id: "Q2", label: "Quarter 2" },
  { id: "Q3", label: "Quarter 3" },
  { id: "Q4", label: "Quarter 4" },
  { id: "every_quarter", label: "Every quarter" },
];

/** An EdPEx Category 7 results item (table `edpex_topic`, /api/edpex). The id
 *  is its code ("7.1") and never changes once created. */
export interface EdpexTopic {
  id: string;
  name: string;
  sortOrder: number;
  /** The topic's areas, in sort order. */
  areas: EdpexArea[];
}

/** An area within an EdPEx topic (table `edpex_area`). id = topicId + code. */
export interface EdpexArea {
  id: string; // "7.1ข"
  topicId: string; // "7.1"
  code: string; // "ข"
  name: string;
  sortOrder: number;
}

/** One per-year target row. yearNo 1..5 maps to startYear..startYear+4. */
export interface AnnualTarget {
  yearNo: number; // 1..5
  targetValue: number | null;
}

export interface StrategicSet {
  id: number;
  name: string;
  description: string | null;
  startYear: number;
  endYear: number; // generated (startYear + 4)
  status: StrategicSetStatus;
  clonedFromSetId: number | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  kpiCount?: number; // populated in list views
  metricCount?: number; // sub-KPIs across the set's KPIs
  /** Performance records activated from this set (any status). */
  performanceRecordCount?: number;
}

/** How a KPI's quarterly target is derived from its annual target.
 *  divide_equally → cumulative annual*q/4 (Q1 25% … Q4 100%);
 *  use_annual     → each quarter's target equals the full annual target. */
export type QuarterlyTargetMode = "divide_equally" | "use_annual";

export interface LibraryKpi {
  id: number;
  setId: number;
  /** Stable UUID linking the same KPI across strategic sets and snapshots,
   *  even when its ranking code, category, type, or wording changes. */
  seriesId?: string;
  name: string;
  description: string | null;
  /** Strategic-taxonomy category (kpi_categories where kpi_type = 'strategic'). */
  categoryId: string | null;
  /** Routine-taxonomy category — the ด้านที่ 1–7 operating areas. Independent
   *  of categoryId; a KPI may carry one of each. */
  routineCategoryId: string | null;
  /** EdPEx results item this KPI reports under (edpex_topic.id, e.g. "7.1"). */
  edpexTopicId?: string | null;
  /** Area within that item (edpex_area.id, e.g. "7.1ข"); always one of the
   *  topic's own areas. */
  edpexAreaId?: string | null;
  /** The KPI's numbered row in the EdPEx SAR ("7.1ข-4"); free text that starts
   *  with edpexAreaId when both are set. */
  edpexIndicatorCode?: string | null;
  kpiType: KpiType;
  /** Auto-generated indicator ranking code (e.g. "K1-1", "O2-3", "R1-1"). */
  rankingCode?: string | null;
  /** User-input ranking number within the KPI's type and category (e.g. 1). */
  rankingNumber?: number | null;
  dataCollectMethod: string | null;
  collectionPeriod: CollectionPeriod;
  dataSourceUrl: string | null;
  committeeId: string | null;
  personInChargeId: string | null;
  weight: number;
  unit: string | null;
  fiveYearTarget: number | null;
  calculationType: KpiCalculationType;
  calculationLogic: string | null;
  formulaId: number | null;
  thresholdGreen: number | null;
  thresholdAmber: number | null;
  /** How quarterly targets are derived for this KPI (and, inherited, its
   *  metrics): cumulative annual*q/4, or the full annual target each quarter. */
  quarterlyTargetMode: QuarterlyTargetMode;
  /** KPI-variable definitions used for leaf-KPI data entry. Variable 1
   *  (Dividend) is required; Variable 2 (Divisor) is used only when the unit is
   *  Percent/Ratio. Value = V1, or (V1/V2)*100 for Percent, V1/V2 for Ratio. */
  variable1Name: string | null;
  variable1Unit: string | null;
  variable2Name: string | null;
  variable2Unit: string | null;
  sortOrder: number;
  /** New KPIs start as drafts: shown with a "D" badge and kept out of
   *  performance records until their first save in the KPI editor. */
  isDraft: boolean;
  annualTargets?: AnnualTarget[];
  metricCount?: number; // populated in list views
}

export interface LibraryMetric {
  id: number;
  kpiId: number;
  /** Stable UUID linking the same sub-KPI across strategic sets and snapshots. */
  seriesId?: string;
  name: string;
  /** Program/curriculum code this sub-KPI was batch-created for ("PH", "PHB"),
   *  or null for a hand-made one. Links it to the catalog across label edits. */
  catalogCode: string | null;
  description: string | null;
  categoryId: string | null;
  dataCollectMethod: string | null;
  collectionPeriod: CollectionPeriod;
  dataSourceUrl: string | null;
  committeeId: string | null;
  personInChargeId: string | null;
  weight: number;
  unit: string | null;
  fiveYearTarget: number | null;
  targetMode: MetricTargetMode;
  thresholdGreen: number | null;
  thresholdAmber: number | null;
  sortOrder: number;
  annualTargets?: AnnualTarget[];
}

export type MetricTargetMode = "none" | "inherit_parent" | "manual";

export interface KpiSeriesMember {
  kpiId: number;
  setId: number;
  setName: string;
  startYear: number;
  endYear: number;
  setStatus: StrategicSetStatus;
  rankingCode: string | null;
  name: string;
  kpiType: KpiType;
  unit: string | null;
  isDraft: boolean;
}

export interface KpiSeriesCandidate {
  kpiId: number;
  seriesId: string;
  setId: number;
  setName: string;
  startYear: number;
  endYear: number;
  rankingCode: string | null;
  name: string;
  kpiType: KpiType;
  unit: string | null;
}

export interface KpiSeriesHistorySegment {
  recordId: number;
  recordName: string;
  status: PerformanceStatus;
  startYear: number;
  endYear: number;
  perfKpiId: number;
  kpiName: string;
  rankingCode: string | null;
  unit: string | null;
  years: {
    yearNo: number;
    annualTarget: number | null;
    quarters: { quarterNo: number; progressValue: number | null }[];
  }[];
}

export interface KpiSeriesHistoryPoint {
  calendarYear: number;
  yearNo: number;
  recordId: number;
  recordName: string;
  startYear: number;
  perfKpiId: number;
  rankingCode: string | null;
  unit: string | null;
  annualTarget: number | null;
  latestQuarter: number | null;
  latestValue: number | null;
  percentOfTarget: number | null;
  quarters: (number | null)[];
}

export interface KpiSeriesHistory {
  seriesId: string;
  segments: KpiSeriesHistorySegment[];
  points: KpiSeriesHistoryPoint[];
  hasUnitChange: boolean;
  hasYearOverlap: boolean;
}

export interface ContinuousDataTablePayload {
  records: {
    id: number;
    sourceSetId: number;
    name: string;
    startYear: number;
    endYear: number;
    status: PerformanceStatus;
    isHidden: boolean;
  }[];
  kpis: PerfKpi[];
  metrics: (PerfMetric & { recordId: number })[];
  categories: KpiCategoryRecord[];
}

// ── Persisted formula engine (distinct from the in-memory Formula* above,
//    which the legacy /formulas pages still use). Numeric BIGINT ids. ──────────
export interface FormulaRecord {
  id: number;
  name: string;
  expression: string;
  currentVersion: string | null;
  variables?: FormulaVariableRecord[];
}

export interface FormulaVariableRecord {
  id: number;
  formulaId: number;
  symbol: string;
  label: string;
  source: string | null;
}

export interface FormulaVersionRecord {
  id: number;
  formulaId: number;
  version: string;
  expression: string;
  author: string | null;
  changeNote: string | null;
  createdAt: string;
}

// ── Performance layer (activated snapshots) ─────────────────────────────────
export interface PerformanceRecord {
  id: number;
  sourceSetId: number;
  name: string;
  startYear: number;
  endYear: number;
  status: PerformanceStatus;
  activatedBy: string | null;
  activatedAt: string;
  lastSyncedAt: string | null;
  kpiCount?: number;
  openPeriodCount?: number;
  /** Any quarter progress or approval exists; such records cannot be deleted. */
  hasRecordedPerformance?: boolean;
  /** Visible to admins only; the API leaves it out for everyone else. */
  isHidden: boolean;
}

export interface PerformancePeriod {
  yearNo: number;
  quarterNo: number;
  isOpen: boolean;
  openedBy: string | null;
  openedAt: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface PerfKpi extends Omit<LibraryKpi, "id" | "setId" | "annualTargets"> {
  id: number;
  recordId: number;
  sourceKpiId: number | null;
  hasChildren: boolean;
  annualTargets?: AnnualTarget[];
  progress?: QuarterProgress[];
  startYear?: number; // from the parent performance_record (detail view)
  /** Set when a data source computes this KPI's value (derived, not stored). */
  fedBy?: { dataSourceId: number; dataSourceName: string } | null;
}

export interface PerfMetric extends Omit<LibraryMetric, "id" | "kpiId" | "annualTargets" | "targetMode"> {
  id: number;
  perfKpiId: number;
  sourceMetricId: number | null;
  annualTargets?: AnnualTarget[];
  progress?: QuarterProgress[];
  startYear?: number;
  recordId?: number;
}

/** One recorded quarter. quarterTarget is computed on read (running sum of
 *  yearTarget/4 across Q1..Q4), never stored. issue + solution are required. */
export interface QuarterProgress {
  yearNo: number; // 1..5
  quarterNo: number; // 1..4
  progressValue: number | null;
  /** The numerator and denominator behind progressValue, whichever engine
   *  produced the row (see valueSource). variable2Value is null when that
   *  engine had no divisor. Only a 'manual' row can be re-derived with
   *  kpiValueFromVariables — the computed pairs follow calculation_type /
   *  the aggregation kind, not the KPI's unit. */
  variable1Value?: number | null;
  variable2Value?: number | null;
  isComputed?: boolean;
  /** Which engine wrote this row. isComputed cannot tell the last two apart. */
  valueSource?: "manual" | "rollup" | "data_source";
  issue: string | null;
  solution: string | null;
  quarterTarget?: number; // derived
}

// ── Approval workflow (LAYER C) ─────────────────────────────────────────────
// Mirrors schema/SHS_KPI_Management_schema.sql perf_kpi_approval[_event].

/** State machine states. A missing DB row is treated as "draft". */
export type ApprovalState =
  | "draft"
  | "submitted"
  | "returned"
  | "forwarded"
  | "approved";

/** The stage a person acts as, resolved from committee position (+ admin role). */
export type StageRole = "member" | "lead" | "counselor" | "admin";

/** Transition verbs a user can invoke. */
export type ApprovalAction =
  | "submit"
  | "return"
  | "forward"
  | "approve"
  | "reject"
  | "reverse";

/** One approval record governing a perf KPI + its metrics for a (year, quarter). */
export interface PerfKpiApproval {
  id: number | null; // null when no row exists yet (implicit draft)
  perfKpiId: number;
  recordId: number;
  committeeId: string | null;
  yearNo: number;
  quarterNo: number;
  state: ApprovalState;
  submittedBy: string | null;
  submittedAt: string | null;
  forwardedBy: string | null;
  forwardedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  // Joined/derived, present on the record-level queue listing:
  kpiName?: string;
  committeeName?: string;
  /** The KPI's person in charge, who may submit it whatever their position. */
  personInChargeId?: string | null;
  unit?: string | null;
  /** Target for this row's yearNo, from perf_kpi_annual_target. */
  annualTarget?: number | null;
  progressValue?: number | null;
  thresholdGreen?: number | null;
  thresholdAmber?: number | null;
  hasChildren?: boolean;
}

/** One append-only audit/comment row in an approval's thread. */
export interface ApprovalEvent {
  id: number;
  approvalId: number;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  action: ApprovalAction;
  fromState: ApprovalState | null;
  toState: ApprovalState;
  comment: string | null;
  createdAt: string;
}

// ── Data sources (LAYER D) ──────────────────────────────────────────────────
// Mirrors schema/SHS_KPI_Management_schema.sql data_source[_column|_entry|_link].
// Committee-owned raw data; linked to library KPIs/metrics as evidence.

export interface AcademicProgram {
  /** Stable code stored in `program` data-source cells, e.g. "PH". */
  code: string;
  /** Thai display name (academic_program.label_th). */
  label: string;
  sortOrder: number;
}

export interface Curriculum {
  /** Stable code stored in `curriculum` data-source cells, e.g. "PHB". */
  code: string;
  /** Owning academic program — drives the cascade in the entry form. */
  programCode: string;
  /** Thai display name (curriculum.label_th). */
  label: string;
  /** "Bachelor's" | "Master's" | "Doctoral" (curriculum.degree_level), or null
   *  when unset. Fills a data source's Degree level column on entry. */
  degreeLevel: string | null;
  sortOrder: number;
}

/** Read-only reference catalog behind the program/curriculum pickers and the
 *  KPI library's batch metric presets. Served by /api/academic-catalog. */
export interface AcademicCatalog {
  programs: AcademicProgram[];
  curricula: Curriculum[];
}

export type DataSourcePeriodGrain = "quarterly" | "annual";
export type DataSourceStatus = "active" | "archived";
export type DataSourceColumnType =
  | "text"
  | "url"
  | "number"
  | "calculated" // read-only result from an arithmetic formula
  | "date"
  | "select"
  | "boolean"
  // Derived-option types: the user does not author their options, so `options`
  // stays NULL in the DB and is resolved at validation/render time instead.
  | "faculty" // stores a faculty.id ("fac-001")
  | "program" // stores an academic_program code ("PH")
  | "curriculum" // stores a curriculum code ("PHB")
  // Validated numbers (lib/kpi/cellFormats.ts):
  | "year_be" // a Buddhist-era year, 2400-2999 (a CE year is rejected with a hint)
  | "month"; // 1-12

/** A cell value as stored in data_source_entry.values_json. */
export type DataSourceCellValue = string | number | boolean | null;

export interface DataSource {
  id: number;
  name: string;
  description: string | null;
  committeeId: string;
  periodGrain: DataSourcePeriodGrain;
  status: DataSourceStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  // Joined/derived on the list endpoint:
  committeeName?: string;
  columnCount?: number;
  entryCount?: number;
  linkCount?: number;
  // Newest entry's created_at — when data, not the source's own definition,
  // was last recorded. Null when there are no entries yet.
  lastEntryAt?: string | null;
}

export interface DataSourceColumn {
  id: number;
  dataSourceId: number;
  colKey: string;
  label: string;
  dataType: DataSourceColumnType;
  unit: string | null;
  /** Allowed values; only meaningful when dataType is "select". */
  options: string[] | null;
  /** Formula for a calculated column, with inputs referenced by col_key. */
  formula?: string | null;
  /** "Ref by": col_key of the program column this faculty or curriculum column
   *  is linked to. Picking a program narrows this column's choices; picking a
   *  value here fills in its program. See lib/kpi/columnLinks.ts. */
  refColKey?: string | null;
  /** The entry form takes several values and saves one row per value. */
  isMultiple?: boolean;
  /** "share" fills this number column with 1/n of a multiple entry's rows. */
  autoFill?: ColumnAutoFill | null;
  isRequired: boolean;
  sortOrder: number;
}

export type ColumnAutoFill = "share";

/** One recorded row. `quarter` is null when the source's grain is "annual". */
export interface DataSourceEntry {
  id: number;
  dataSourceId: number;
  year: number;
  quarter: number | null;
  values: Record<string, DataSourceCellValue>;
  calculationErrors?: Record<string, "missingInput" | "divisionByZero" | "invalidResult" | "invalidFormula">;
  note: string | null;
  /** Saved with a required value empty (CSV "Import anyway with flag", or an edit
   *  left incomplete). Stored, not derived: no KPI counts the row until a save
   *  that fills it in clears the flag. */
  isIncomplete: boolean;
  recordedBy: string | null;
  createdAt: string;
  updatedAt: string;
  recordedByName?: string;
}

/** Which rows of a data source count, and how they turn into a number. */
export type FilterOperator = "eq" | "in" | "gte" | "lte" | "between";

/** One condition. `field` is a data_source_column.col_key, or PERIOD_FIELD
 *  ("__period") for the entry's own year/quarter. Exactly one of value / values
 *  carries the operand, depending on the operator. */
export interface DataSourceFilter {
  field: string;
  operator: FilterOperator;
  /** Same shape as a stored cell, so a boolean column's filter is a boolean.
   *  Set for every operator except "in". */
  value?: DataSourceCellValue;
  /** Set only for "between", where both bounds are inclusive. */
  valueTo?: DataSourceCellValue;
  /** Set only for "in" — the allowed values, deduped and non-empty. Gives OR
   *  within a single field; conditions across fields remain ANDed. */
  values?: DataSourceCellValue[];
}

export type AggregationKind =
  | "sum"
  | "avg"
  | "count"
  | "count_distinct"
  | "latest"
  | "percent_of"
  | "ratio_of";

/** Where a proportion's denominator comes from. Absent ⇒ "rows". */
export type DenominatorSource = "rows" | "faculty";

/** How a link turns matching rows into one number. Exactly one per link.
 *
 *  There is no separate dividend/divisor pair: percent_of and ratio_of already
 *  return the value together with the numerator and denominator that produced
 *  it (aggregateParts), which is what perf_*_quarter_progress stores in
 *  progress_value / variable1_value / variable2_value. A second mapping would
 *  be a redundant way to say the same thing — see
 *  scripts/migrate-link-value-slots.mjs for the "slot" field it replaced. */
export interface DataSourceLinkMapping {
  aggregation: AggregationKind;
  /** The column being aggregated. Null (and unused) when aggregation is "count".
   *  For "count_distinct" it may be any column type: the value is the number of
   *  distinct non-blank values in it (e.g. papers, not author rows).
   *  Optional for percent_of / ratio_of, which fall back to counting rows. */
  columnKey: string | null;
  /** Which rows count. Under percent_of / ratio_of with denominatorSource
   *  "rows", this set doubles as the population (the denominator) and
   *  numeratorFilters narrows the top within it; under "faculty" the divisor
   *  comes from the roster, so this selects the numerator rows directly. */
  filters: DataSourceFilter[];
  /** Narrows the numerator inside the population. percent_of / ratio_of with
   *  denominatorSource "rows" only; absent otherwise. */
  numeratorFilters?: DataSourceFilter[];
  /** The column totalled on TOP of the fraction, when it differs from columnKey
   *  (which stays the bottom) — e.g. employed ÷ graduates, two number columns of
   *  the same row. percent_of / ratio_of with denominatorSource "rows" only;
   *  absent ⇒ both sides total columnKey, and only the row set differs. */
  numeratorColumnKey?: string | null;
  /** "Count of rows (distinct)": both sides of a percent_of / ratio_of count the
   *  distinct non-blank values of this column (any type) instead of rows — e.g.
   *  papers, not author rows. columnKey and numeratorColumnKey are then unset.
   *  Under denominatorSource "faculty" only the top is a distinct count. */
  distinctColumnKey?: string | null;
  /** percent_of / ratio_of only. */
  denominatorSource?: DenominatorSource;
  /** Which ranks count toward the headcount, always further restricted to
   *  active staff. denominatorSource === "faculty" only. */
  facultyRanks?: Rank[];
}

/** Feed edge from a data source to a library KPI or metric. Exactly one of
 *  libraryKpiId / libraryMetricId is set. `mappings` says which rows produce the
 *  target's quarterly value; an empty array means the link is evidence only. */
export interface DataSourceLink {
  id: number;
  dataSourceId: number;
  libraryKpiId: number | null;
  libraryMetricId: number | null;
  mappings: DataSourceLinkMapping[];
  note: string | null;
  // Joined for display:
  kpiName?: string;
  metricName?: string;
  setName?: string;
  dataSourceName?: string;
  /** The committee of the KPI or metric this link targets (a metric's own,
   *  else its KPI's); null when unassigned. */
  targetCommitteeId?: string | null;
}

/** A data source reached from a performance KPI — linked either to the library
 *  KPI it was snapshotted from, or to one of its metrics. `links` carries every
 *  link that reaches this KPI, including evidence-only ones (empty mappings),
 *  which show their data but never feed a value. */
export interface PerfKpiSource {
  id: number;
  name: string;
  periodGrain: DataSourcePeriodGrain;
  committeeId: string;
  committeeName: string | null;
  status: DataSourceStatus;
  links: DataSourceLink[];
}
