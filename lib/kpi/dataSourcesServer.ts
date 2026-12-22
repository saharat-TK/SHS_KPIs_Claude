// Server-only helpers for data sources. Never import from a "use client"
// component — it pulls in the MySQL pool.
import { NextResponse } from "next/server";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { buildRefLookups, checkRefConsistency } from "@/lib/kpi/columnLinks";
import type {
  DataSourceCellValue,
  DataSourceColumn,
  DataSourceEntry,
  DataSourceLink,
  DataSourceLinkMapping,
  Position,
  Role,
} from "@/lib/types";
import { sourceManagerAccess, DataSourceValidationError } from "@/lib/kpi/dataSources";
import { actorErrorResponse } from "@/lib/auth/errors";
import { validateMappings } from "@/lib/kpi/dataSourceFilters";
import { loadAcademicCatalog } from "@/lib/kpi/academicCatalogServer";
import {
  createEntryCalculator,
  createEntryCalculationReader,
  type StoredCalculations,
} from "@/lib/kpi/calculatedColumns";

type Db = Pool | PoolConnection;

/** Auth failures answer 401/403, bad input 400 with its message; anything else
 *  is a real failure. */
export function errorResponse(err: unknown, fallback: string) {
  const actorError = actorErrorResponse(err);
  if (actorError) return actorError;
  if (err instanceof DataSourceValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json(
    { error: err instanceof Error ? err.message : fallback },
    { status: 500 },
  );
}

export const DATA_SOURCE_SELECT = `
  d.id, d.name, d.description, d.committee_id AS committeeId,
  d.period_grain AS periodGrain, d.status,
  d.created_by AS createdBy, d.created_at AS createdAt, d.updated_at AS updatedAt,
  c.name AS committeeName,
  (SELECT COUNT(*) FROM data_source_column x WHERE x.data_source_id = d.id) AS columnCount,
  (SELECT COUNT(*) FROM data_source_entry e WHERE e.data_source_id = d.id) AS entryCount,
  (SELECT COUNT(*) FROM data_source_link l WHERE l.data_source_id = d.id) AS linkCount,
  (SELECT MAX(e.created_at) FROM data_source_entry e WHERE e.data_source_id = d.id) AS lastEntryAt
`;

export const DATA_SOURCE_FROM = `
  FROM data_source d
  LEFT JOIN committees c ON c.id = d.committee_id
`;

export const COLUMN_SELECT = `
  id, data_source_id AS dataSourceId, col_key AS colKey, label,
  data_type AS dataType, unit, options, formula, ref_col_key AS refColKey,
  is_multiple AS isMultiple, auto_fill AS autoFill, is_required AS isRequired,
  sort_order AS sortOrder
`;

/** mysql2 returns JSON columns as objects on MySQL but as strings on MariaDB
 *  (where JSON is a LONGTEXT alias). Normalise both to a parsed value. */
export function parseJsonColumn<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function mapColumnRow(row: RowDataPacket): DataSourceColumn {
  return {
    id: Number(row.id),
    dataSourceId: Number(row.dataSourceId),
    colKey: row.colKey,
    label: row.label,
    dataType: row.dataType,
    unit: row.unit ?? null,
    options: parseJsonColumn<string[] | null>(row.options, null),
    formula: row.formula ?? null,
    refColKey: row.refColKey ?? null,
    isMultiple: !!row.isMultiple,
    autoFill: row.autoFill === "share" ? "share" : null,
    isRequired: !!row.isRequired,
    sortOrder: Number(row.sortOrder),
  };
}

export const ENTRY_SELECT = `
  e.id, e.data_source_id AS dataSourceId, e.year, e.quarter,
  e.values_json AS valuesJson, e.calculated_values AS calculatedValues,
  e.note, e.is_incomplete AS isIncomplete,
  e.recorded_by AS recordedBy,
  e.created_at AS createdAt, e.updated_at AS updatedAt,
  f.name AS recordedByName
`;

export const ENTRY_FROM = `
  FROM data_source_entry e
  LEFT JOIN faculty f ON f.id = e.recorded_by
`;

export function createEntryCellReader(columns: DataSourceColumn[]) {
  const read = createEntryCalculationReader(columns);
  return (row: RowDataPacket) => read(
    parseJsonColumn(row.valuesJson, {}),
    parseJsonColumn<StoredCalculations | null>(row.calculatedValues, null),
  );
}

export function createEntryCalculationWriter(columns: DataSourceColumn[]) {
  const calculate = createEntryCalculator(columns);
  return (values: DataSourceEntry["values"]) => {
    const stored = calculate(values);
    return stored === null ? null : JSON.stringify(stored);
  };
}

export function createEntryRowMapper(columns: DataSourceColumn[]) {
  const readCells = createEntryCellReader(columns);
  return (row: RowDataPacket): DataSourceEntry => ({
    id: Number(row.id),
    dataSourceId: Number(row.dataSourceId),
    year: Number(row.year),
    quarter: row.quarter == null ? null : Number(row.quarter),
    ...readCells(row),
    note: row.note ?? null,
    isIncomplete: !!row.isIncomplete,
    recordedBy: row.recordedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    recordedByName: row.recordedByName ?? undefined,
  });
}

/** Serialize source changes that can affect the calculated values fed to KPIs. */
export async function lockDataSource(conn: PoolConnection, id: number | string) {
  await conn.query("SELECT id FROM data_source WHERE id = ? FOR UPDATE", [id]);
}

export async function loadSourceColumns(db: Db, id: number | string): Promise<DataSourceColumn[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMN_SELECT} FROM data_source_column
      WHERE data_source_id = ? ORDER BY sort_order, id`,
    [id],
  );
  return rows.map(mapColumnRow);
}

export const LINK_SELECT = `
  l.id, l.data_source_id AS dataSourceId,
  l.library_kpi_id AS libraryKpiId, l.library_metric_id AS libraryMetricId,
  l.mappings, l.note,
  k.name AS kpiName, m.name AS metricName, s.name AS setName,
  d.name AS dataSourceName,
  CASE WHEN l.library_metric_id IS NOT NULL THEN m.committee_id
       ELSE k.committee_id END AS targetCommitteeId
`;

/** A link targets a KPI directly, or a metric (whose parent KPI gives the set). */
export const LINK_FROM = `
  FROM data_source_link l
  LEFT JOIN data_source   d ON d.id = l.data_source_id
  LEFT JOIN library_metric m ON m.id = l.library_metric_id
  LEFT JOIN library_kpi    k ON k.id = COALESCE(l.library_kpi_id, m.kpi_id)
  LEFT JOIN strategic_set  s ON s.id = k.set_id
`;

export function mapLinkRow(row: RowDataPacket): DataSourceLink {
  return {
    id: Number(row.id),
    dataSourceId: Number(row.dataSourceId),
    libraryKpiId: row.libraryKpiId == null ? null : Number(row.libraryKpiId),
    libraryMetricId: row.libraryMetricId == null ? null : Number(row.libraryMetricId),
    mappings: parseJsonColumn<DataSourceLinkMapping[]>(row.mappings, []),
    note: row.note ?? null,
    kpiName: row.kpiName ?? undefined,
    metricName: row.metricName ?? undefined,
    setName: row.setName ?? undefined,
    dataSourceName: row.dataSourceName ?? undefined,
    targetCommitteeId: row.targetCommitteeId ?? null,
  };
}

/** Validate a link's mappings against the source's own columns and grain.
 *  Rethrows as DataSourceValidationError so errorResponse answers 400.
 *
 *  The target needs no say: every link, KPI or metric, carries one mapping
 *  producing one number, so there is nothing left for a KPI's unit to permit. */
export async function validateLinkMappings(
  db: Db,
  dataSourceId: number | string,
  raw: unknown,
): Promise<DataSourceLinkMapping[]> {
  const source = await loadSourceShape(db, dataSourceId);
  if (!source) throw new DataSourceValidationError("Data source not found");

  const columns = await resolveColumnOptions(db, source.columns);
  try {
    return validateMappings(columns, source.periodGrain, raw);
  } catch (err) {
    throw new DataSourceValidationError(
      err instanceof Error ? err.message : "Invalid filter",
    );
  }
}

/** Fill in `options` for derived-option columns so validateEntryValues can check them
 *  the same way it checks a `select`. Faculty ids come from the live roster (active
 *  staff only); program and curriculum codes from the academic catalog tables.
 *  Nothing here is persisted — data_source_column.options stays NULL for these types.
 *
 *  Call this immediately before validating an entry write. */
export async function resolveColumnOptions(
  db: Db,
  columns: DataSourceColumn[],
): Promise<DataSourceColumn[]> {
  // Only pay for the roster query when a faculty column is actually present.
  let facultyIds: string[] | null = null;
  if (columns.some((c) => c.dataType === "faculty")) {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id FROM faculty WHERE status = 'active'",
    );
    facultyIds = rows.map((r) => String(r.id));
  }

  // Likewise for the catalog — one load covers both program and curriculum.
  const needsCatalog = columns.some(
    (c) => c.dataType === "program" || c.dataType === "curriculum",
  );
  const catalog = needsCatalog ? await loadAcademicCatalog(db) : null;

  return columns.map((c) => {
    if (c.dataType === "faculty") return { ...c, options: facultyIds ?? [] };
    if (c.dataType === "program") {
      return { ...c, options: catalog?.programs.map((p) => p.code) ?? [] };
    }
    if (c.dataType === "curriculum") {
      return { ...c, options: catalog?.curricula.map((x) => x.code) ?? [] };
    }
    return c;
  });
}

/** Throw a 400 when a row breaks a "ref by" pair — a faculty member or
 *  curriculum recorded under a program it doesn't belong to. Loads the roster
 *  and catalog only when the source actually has a ref pair, and returns a
 *  checker so a bulk import pays for that once.
 *
 *  Stored values stay snapshots: this runs on write only, so a later program
 *  move does not invalidate rows already recorded. */
export async function loadRefChecker(
  db: Db,
  columns: DataSourceColumn[],
): Promise<(values: Record<string, unknown>) => void> {
  if (!columns.some((c) => c.refColKey)) return () => {};
  const [[rows], catalog] = await Promise.all([
    db.query<RowDataPacket[]>("SELECT id, program FROM faculty"),
    loadAcademicCatalog(db),
  ]);
  const lookups = buildRefLookups(
    rows.map((r) => ({ id: String(r.id), program: r.program ?? null })),
    catalog,
  );
  return (values) => {
    const problems = checkRefConsistency(
      columns,
      values as Record<string, DataSourceCellValue>,
      lookups,
    );
    if (problems.length > 0) throw new DataSourceValidationError(problems[0]);
  };
}

/** Load a data source's shape (grain + columns), or null when it doesn't exist. */
export async function loadSourceShape(
  db: Db,
  dataSourceId: number | string,
): Promise<{
  id: number;
  committeeId: string;
  periodGrain: "quarterly" | "annual";
  status: "active" | "archived";
  columns: DataSourceColumn[];
} | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, committee_id AS committeeId, period_grain AS periodGrain, status
       FROM data_source WHERE id = ?`,
    [dataSourceId],
  );
  if (rows.length === 0) return null;

  return {
    id: Number(rows[0].id),
    committeeId: rows[0].committeeId,
    periodGrain: rows[0].periodGrain,
    status: rows[0].status,
    columns: await loadSourceColumns(db, dataSourceId),
  };
}

/** Mirror of lib/auth/can.ts for entry writes, applied server-side.
 *
 *  Both arguments now come from the session (see lib/auth/session.ts), so this
 *  is a real security boundary rather than the consistency guard it used to be
 *  when the caller supplied its own role.
 *
 *  `reviewer` and `viewer` fall through to the same refusal as any other
 *  non-committee role — neither records data.
 *
 *  Returns an error message, or null when the write is allowed. */
export async function checkEntryWriteAccess(
  db: Db,
  source: { committeeId: string; status: string },
  actorId: string,
  actorRole: Role,
): Promise<string | null> {
  if (source.status === "archived") {
    return "This data source is archived and no longer accepts entries";
  }
  if (actorRole === "admin") return null;
  if (actorRole !== "committee") {
    return "Your role cannot record data source entries";
  }

  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT 1 FROM committee_memberships WHERE faculty_id = ? AND committee_id = ?`,
    [actorId, source.committeeId],
  );
  return rows.length > 0
    ? null
    : "You can only record data for your own committee's data sources";
}

/** Who may manage a source's columns and KPI links: an admin, or a
 *  committee-role Committee and Secretary of the source's own committee
 *  (sourceManagerAccess).
 *  Returns the access kind, or an error message to answer 403 with. */
export async function checkSourceManagerAccess(
  db: Db,
  source: { committeeId: string },
  actorId: string,
  actorRole: Role,
): Promise<{ access: "admin" | "secretary" } | { error: string }> {
  let position: Position | null = null;
  if (actorRole !== "admin") {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT position FROM committee_memberships WHERE faculty_id = ? AND committee_id = ?`,
      [actorId, source.committeeId],
    );
    position = (rows[0]?.position as Position | undefined) ?? null;
  }
  const access = sourceManagerAccess(actorRole, position);
  return access
    ? { access }
    : {
        error:
          "Only an admin or this committee's Committee and Secretary can manage this data source",
      };
}

/** Whether `actorId` is Committee and Secretary of `committeeId` with the
 *  committee app role — the secretary half of sourceManagerAccess, for
 *  checks that are about a committee rather than an existing source
 *  (creating a source, moving one). Admins answer false: they are let
 *  through separately. */
export async function isSecretaryOf(
  db: Db,
  actorId: string,
  actorRole: Role,
  committeeId: string | null | undefined,
): Promise<boolean> {
  if (actorRole !== "committee" || !committeeId) return false;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT position FROM committee_memberships WHERE faculty_id = ? AND committee_id = ?`,
    [actorId, committeeId],
  );
  return sourceManagerAccess(actorRole, (rows[0]?.position as Position | undefined) ?? null) ===
    "secretary";
}

/** KPIs/metrics outside `ownCommitteeIds` that this source actually feeds
 *  (a link with mappings; evidence-only links feed nothing). An unassigned
 *  target counts as outside, as in foreignLinksBrokenByColumns. Used to stop a
 *  secretary deleting what another committee's KPI depends on. */
export async function foreignFedTargets(
  db: Db,
  dataSourceId: number | string,
  ownCommitteeIds: string[],
): Promise<string[]> {
  const [links] = await db.query<RowDataPacket[]>(
    `SELECT l.mappings,
            COALESCE(m.name, k.name) AS targetName,
            CASE WHEN l.library_metric_id IS NOT NULL THEN m.committee_id
                 ELSE k.committee_id END AS targetCommitteeId
       FROM data_source_link l
       LEFT JOIN library_metric m ON m.id = l.library_metric_id
       LEFT JOIN library_kpi    k ON k.id = COALESCE(l.library_kpi_id, m.kpi_id)
      WHERE l.data_source_id = ?`,
    [dataSourceId],
  );
  return links.flatMap((row) => {
    const committeeId = (row.targetCommitteeId as string | null) ?? null;
    if (committeeId && ownCommitteeIds.includes(committeeId)) return [];
    if (parseJsonColumn<unknown[]>(row.mappings, []).length === 0) return [];
    return [String(row.targetName ?? "a linked KPI")];
  });
}

/** The committee a link target belongs to: a metric's own committee, else its
 *  KPI's — the same choice foreignLinksBrokenByColumns makes. `null` when the
 *  target exists but is unassigned; `undefined` when there is no such target. */
export async function linkTargetCommittee(
  db: Db,
  target: { libraryKpiId: number | null; libraryMetricId: number | null },
): Promise<string | null | undefined> {
  const [rows] = target.libraryMetricId !== null
    ? await db.query<RowDataPacket[]>(
        "SELECT committee_id AS committeeId FROM library_metric WHERE id = ?",
        [target.libraryMetricId],
      )
    : await db.query<RowDataPacket[]>(
        "SELECT committee_id AS committeeId FROM library_kpi WHERE id = ?",
        [target.libraryKpiId],
      );
  if (rows.length === 0) return undefined;
  return (rows[0].committeeId as string | null) ?? null;
}

export async function rejectMappedCalculatedColumnRemoval(
  db: Db,
  dataSourceId: number,
  removed: ReadonlyMap<string, string>,
) {
  if (removed.size === 0) return;
  const [links] = await db.query<RowDataPacket[]>(
    "SELECT mappings FROM data_source_link WHERE data_source_id = ?",
    [dataSourceId],
  );
  for (const link of links) {
    for (const mapping of parseJsonColumn<DataSourceLinkMapping[]>(link.mappings, [])) {
      const keys = [
        mapping.columnKey, mapping.numeratorColumnKey, mapping.distinctColumnKey,
        ...(mapping.filters ?? []).map((filter) => filter.field),
        ...(mapping.numeratorFilters ?? []).map((filter) => filter.field),
      ];
      for (const key of keys) {
        const label = key && removed.get(key);
        if (label) {
          throw new DataSourceValidationError(`"${label}" is used in a KPI or sub-KPI mapping. Remove it from the mapping before deleting the column.`);
        }
      }
    }
  }
}

/** Check the new shape for broken mappings to other committees' KPIs.
 *  Runs after writing the columns in the same transaction. */
export async function foreignLinksBrokenByColumns(
  db: Db,
  dataSourceId: number | string,
  ownCommitteeIds: string[],
): Promise<{ name: string; committeeId: string | null }[]> {
  const source = await loadSourceShape(db, dataSourceId);
  if (!source) return [];
  const columns = await resolveColumnOptions(db, source.columns);

  const [links] = await db.query<RowDataPacket[]>(
    `SELECT l.mappings,
            COALESCE(m.name, k.name) AS targetName,
            CASE WHEN l.library_metric_id IS NOT NULL THEN m.committee_id
                 ELSE k.committee_id END AS targetCommitteeId
       FROM data_source_link l
       LEFT JOIN library_metric m ON m.id = l.library_metric_id
       LEFT JOIN library_kpi    k ON k.id = COALESCE(l.library_kpi_id, m.kpi_id)
      WHERE l.data_source_id = ?`,
    [dataSourceId],
  );

  return links.flatMap((row) => {
    const committeeId = (row.targetCommitteeId as string | null) ?? null;
    if (committeeId && ownCommitteeIds.includes(committeeId)) return [];

    const mappings = parseJsonColumn<unknown[]>(row.mappings, []);
    // Evidence-only links read no columns, so nothing can break them.
    if (mappings.length === 0) return [];
    try {
      validateMappings(columns, source.periodGrain, mappings);
      return [];
    } catch {
      return [{ name: String(row.targetName ?? "a linked KPI"), committeeId }];
    }
  });
}
