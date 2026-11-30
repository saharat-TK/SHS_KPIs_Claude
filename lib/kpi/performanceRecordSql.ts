// SQL shared by the performance-record routes. Server-side only by use; it is
// a plain string so the routes and the guarded DELETE stay in step.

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

/** mysql2 returns the EXISTS flag as 0/1; the API exposes a boolean. */
export function withRecordedFlag<T extends object>(
  row: T,
): T & { hasRecordedPerformance: boolean } {
  const raw = (row as { hasRecordedPerformance?: unknown }).hasRecordedPerformance;
  return { ...row, hasRecordedPerformance: Boolean(Number(raw)) };
}
