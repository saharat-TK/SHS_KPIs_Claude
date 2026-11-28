// Explicit, leaf-first deletes for the library and performance trees.
//
// Why not rely on ON DELETE CASCADE: on MySQL 9.x with SQL-layer foreign keys
// (innodb_native_foreign_keys=OFF), a cascade two levels deep only reaches the
// children of the FIRST parent row. Deleting a set with five KPIs removed all
// five KPIs but only the first KPI's sub-KPIs; the rest stayed behind as
// orphans. data_source_link also has no foreign keys in some databases (the
// migration skips an existing table), so nothing ever removed its rows.
//
// So every delete below removes the deepest rows first and its own target last.
// Each runs on the caller's connection, inside the caller's transaction. Empty
// id lists are a no-op; `IN (?)` with an empty array would be a syntax error.

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

async function ids(conn: PoolConnection, sql: string, params: unknown[]): Promise<number[]> {
  const [rows] = await conn.query<RowDataPacket[]>(sql, params);
  return rows.map((r) => Number(r.id));
}

/** Library sub-KPIs: their data-source links, annual targets, then the rows.
 *  Returns how many sub-KPI rows were deleted. */
export async function deleteLibraryMetrics(
  conn: PoolConnection,
  metricIds: number[],
): Promise<number> {
  if (metricIds.length === 0) return 0;
  await conn.query("DELETE FROM data_source_link WHERE library_metric_id IN (?)", [metricIds]);
  await conn.query("DELETE FROM library_metric_annual_target WHERE metric_id IN (?)", [metricIds]);
  return affected(await conn.query("DELETE FROM library_metric WHERE id IN (?)", [metricIds]));
}

function affected([res]: [unknown, unknown]): number {
  return (res as ResultSetHeader).affectedRows;
}

/** Library KPIs with everything under them: sub-KPIs (with their links and
 *  targets), the KPIs' own links and targets, then the KPIs. Returns how many
 *  KPI rows were deleted. perf_kpi.source_kpi_id is SET NULL, one level deep,
 *  so performance records keep their copies as before. */
export async function deleteLibraryKpis(conn: PoolConnection, kpiIds: number[]): Promise<number> {
  if (kpiIds.length === 0) return 0;
  const metricIds = await ids(conn, "SELECT id FROM library_metric WHERE kpi_id IN (?)", [kpiIds]);
  await deleteLibraryMetrics(conn, metricIds);
  await conn.query("DELETE FROM data_source_link WHERE library_kpi_id IN (?)", [kpiIds]);
  await conn.query("DELETE FROM library_kpi_annual_target WHERE kpi_id IN (?)", [kpiIds]);
  return affected(await conn.query("DELETE FROM library_kpi WHERE id IN (?)", [kpiIds]));
}

/** A whole strategic set's library: every KPI tree, then its categories. The
 *  caller deletes the strategic_set row itself (after its own guards). */
export async function deleteSetLibrary(conn: PoolConnection, setId: number) {
  const kpiIds = await ids(conn, "SELECT id FROM library_kpi WHERE set_id = ?", [setId]);
  await deleteLibraryKpis(conn, kpiIds);
  await conn.query("DELETE FROM kpi_categories WHERE set_id = ?", [setId]);
}

/** Performance sub-KPIs: progress and annual targets, then the rows. */
export async function deletePerfMetrics(conn: PoolConnection, perfMetricIds: number[]) {
  if (perfMetricIds.length === 0) return;
  await conn.query("DELETE FROM perf_metric_quarter_progress WHERE perf_metric_id IN (?)", [perfMetricIds]);
  await conn.query("DELETE FROM perf_metric_annual_target WHERE perf_metric_id IN (?)", [perfMetricIds]);
  await conn.query("DELETE FROM perf_metric WHERE id IN (?)", [perfMetricIds]);
}

/** Performance KPIs with everything under them: sub-KPIs, approvals (with
 *  their events), progress and annual targets, then the rows. */
export async function deletePerfKpis(conn: PoolConnection, perfKpiIds: number[]) {
  if (perfKpiIds.length === 0) return;
  const perfMetricIds = await ids(conn, "SELECT id FROM perf_metric WHERE perf_kpi_id IN (?)", [perfKpiIds]);
  await deletePerfMetrics(conn, perfMetricIds);
  const approvalIds = await ids(conn, "SELECT id FROM perf_kpi_approval WHERE perf_kpi_id IN (?)", [perfKpiIds]);
  await deleteApprovals(conn, approvalIds);
  await conn.query("DELETE FROM perf_kpi_quarter_progress WHERE perf_kpi_id IN (?)", [perfKpiIds]);
  await conn.query("DELETE FROM perf_kpi_annual_target WHERE perf_kpi_id IN (?)", [perfKpiIds]);
  await conn.query("DELETE FROM perf_kpi WHERE id IN (?)", [perfKpiIds]);
}

async function deleteApprovals(conn: PoolConnection, approvalIds: number[]) {
  if (approvalIds.length === 0) return;
  await conn.query("DELETE FROM perf_kpi_approval_event WHERE approval_id IN (?)", [approvalIds]);
  await conn.query("DELETE FROM perf_kpi_approval WHERE id IN (?)", [approvalIds]);
}

/** Everything a performance record owns. The caller deletes the
 *  performance_record row itself. */
export async function deleteRecordContents(conn: PoolConnection, recordId: number) {
  const perfKpiIds = await ids(conn, "SELECT id FROM perf_kpi WHERE record_id = ?", [recordId]);
  await deletePerfKpis(conn, perfKpiIds);
  // Approvals hang off the record too; any left after the KPI pass go here.
  const approvalIds = await ids(conn, "SELECT id FROM perf_kpi_approval WHERE record_id = ?", [recordId]);
  await deleteApprovals(conn, approvalIds);
  await conn.query("DELETE FROM performance_record_period WHERE record_id = ?", [recordId]);
}
