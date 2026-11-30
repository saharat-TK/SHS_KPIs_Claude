import type { PerformanceStatus } from "@/lib/types";

export const PERFORMANCE_RECORD_STATUSES = ["active", "inactive", "completed"] as const;

export function isPerformanceStatus(value: unknown): value is PerformanceStatus {
  return typeof value === "string" && PERFORMANCE_RECORD_STATUSES.includes(value as PerformanceStatus);
}

export function isActivePerformanceRecord(status: PerformanceStatus): boolean {
  return status === "active";
}

// ── Deleting a record ───────────────────────────────────────────────────────
// Shared by DELETE /api/performance-records/[id] (which enforces) and the
// Performance page (which explains), so the two cannot drift apart.

export interface RecordDeleteInput {
  status: PerformanceStatus;
  /** Any KPI/sub-KPI quarter progress (manual, roll-up or data-source) or any
   *  approval exists for the record. */
  hasRecordedPerformance?: boolean;
}

/** null when the record can be deleted, otherwise the reason it can't. */
export function recordDeleteBlockReason(record: RecordDeleteInput): string | null {
  if (record.status !== "inactive") return "Only inactive records can be deleted";
  if (record.hasRecordedPerformance) return "Performance has already been recorded";
  return null;
}

export function canDeleteRecord(record: RecordDeleteInput): boolean {
  return recordDeleteBlockReason(record) === null;
}

/** Body copy for the "delete this record" confirmation. */
export function describeRecordDeletion(name: string, kpiCount: number): string {
  const kpis = `${kpiCount} KPI${kpiCount === 1 ? "" : "s"}`;
  return (
    `Delete "${name}"? Its ${kpis}, sub-KPIs, annual targets and recording ` +
    `periods will be removed. This can't be undone.`
  );
}
