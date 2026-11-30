// SQL and visibility guards shared by the performance-record routes. Server
// only: it pulls in the auth policy and is called with a mysql2 pool or
// connection, so routes and the guarded DELETE stay in step.
import type { RowDataPacket } from "mysql2";
import type { Pool, PoolConnection } from "mysql2/promise";
import { can } from "@/lib/auth/can";
import { ActorError } from "@/lib/auth/errors";
import type { SessionActor } from "@/lib/auth/allowlist";

type Db = Pool | PoolConnection;

/**
 * 1 when anything has been recorded against record `r` — any KPI or sub-KPI
 * quarter progress (manual, roll-up or data-source) or any approval — else 0.
 * Expects the record table to be aliased `r`.
 */
export const HAS_RECORDED_PERFORMANCE_SQL = `(
  EXISTS(SELECT 1 FROM perf_kpi_quarter_progress qp
           JOIN perf_kpi k ON k.id = qp.perf_kpi_id
          WHERE k.record_id = r.id)
  OR EXISTS(SELECT 1 FROM perf_metric_quarter_progress mp
              JOIN perf_metric m ON m.id = mp.perf_metric_id
              JOIN perf_kpi k ON k.id = m.perf_kpi_id
             WHERE k.record_id = r.id)
  OR EXISTS(SELECT 1 FROM perf_kpi_approval a WHERE a.record_id = r.id)
)`;

/** mysql2 returns the EXISTS and is_hidden flags as 0/1; the API exposes
 *  booleans. */
export function withRecordedFlag<T extends object>(
  row: T,
): T & { hasRecordedPerformance: boolean; isHidden: boolean } {
  const raw = row as { hasRecordedPerformance?: unknown; isHidden?: unknown };
  return {
    ...row,
    hasRecordedPerformance: Boolean(Number(raw.hasRecordedPerformance)),
    isHidden: Boolean(Number(raw.isHidden)),
  };
}

// ── Hidden records ──────────────────────────────────────────────────────────
// A hidden record is visible only to roles that can configure KPIs (admins).
// The effective role decides, so an admin using "View as" sees what that role
// sees. Everyone else gets the same 404 as for a record that doesn't exist.

/** Whether this actor may see hidden performance records. */
export function actorSeesHiddenRecords(actor: SessionActor): boolean {
  return can(
    {
      id: actor.facultyId,
      name: actor.name,
      email: actor.email,
      role: actor.role,
      facultyId: actor.facultyId,
      committeeIds: actor.committeeIds,
      committeeId: actor.committeeId ?? undefined,
    },
    "configure_kpis",
  );
}

const NOT_FOUND = "Performance record not found";

async function assertVisible(
  db: Db,
  actor: SessionActor,
  sql: string,
  id: number | string,
  notFound: string,
): Promise<void> {
  if (actorSeesHiddenRecords(actor)) return;
  const [rows] = await db.query<RowDataPacket[]>(sql, [id]);
  if (rows.length > 0 && Number(rows[0].isHidden) === 1) {
    throw new ActorError(404, notFound);
  }
}

/** Throws ActorError(404) when record `recordId` is hidden from this actor.
 *  A missing record passes through, so the route's own 404 still applies. */
export function assertRecordVisible(
  db: Db,
  actor: SessionActor,
  recordId: number | string,
): Promise<void> {
  return assertVisible(
    db,
    actor,
    "SELECT is_hidden AS isHidden FROM performance_record WHERE id = ?",
    recordId,
    NOT_FOUND,
  );
}

/** As assertRecordVisible, for a route keyed by perf_kpi id. */
export function assertPerfKpiVisible(
  db: Db,
  actor: SessionActor,
  perfKpiId: number | string,
): Promise<void> {
  return assertVisible(
    db,
    actor,
    `SELECT r.is_hidden AS isHidden
       FROM perf_kpi k JOIN performance_record r ON r.id = k.record_id
      WHERE k.id = ?`,
    perfKpiId,
    "Performance KPI not found",
  );
}

/** As assertRecordVisible, for a route keyed by perf_metric id. */
export function assertPerfMetricVisible(
  db: Db,
  actor: SessionActor,
  perfMetricId: number | string,
): Promise<void> {
  return assertVisible(
    db,
    actor,
    `SELECT r.is_hidden AS isHidden
       FROM perf_metric m
       JOIN perf_kpi k ON k.id = m.perf_kpi_id
       JOIN performance_record r ON r.id = k.record_id
      WHERE m.id = ?`,
    perfMetricId,
    "Performance sub-KPI not found",
  );
}
