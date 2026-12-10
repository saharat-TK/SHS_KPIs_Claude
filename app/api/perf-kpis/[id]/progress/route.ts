import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import { unitNeedsDivisor, kpiValueFromVariables } from "@/lib/kpi/progress";
import { KPI_QUARTER_PROGRESS_FIELDS } from "@/lib/kpi/fields";
import { getApprovalState, resolvePosition, resolveSystemRole } from "@/lib/kpi/approvalServer";
import {
  approvalLockForState,
  canEditDespiteApprovalLock,
  resolveStageRoles,
} from "@/lib/kpi/approvalWorkflow";
import { requirePermission, actorErrorResponse } from "@/lib/auth/session";
import { assertPerfKpiVisible } from "@/lib/kpi/performanceRecordSql";

export const dynamic = "force-dynamic";

function numOrNull(v: unknown): number | null {
  return v == null || v === "" ? null : Number(v);
}

// Upsert one quarter of KPI progress. For a leaf KPI the user enters
// progress_value directly; for a has_children KPI the value is roll-up-computed
// (from metrics) so we only record the required Issue/Solution here.
// Leaf rows are stamped value_source='manual' — the one provenance under which
// progress_value is re-derivable from the stored variables via
// kpiValueFromVariables (see lib/kpi/performance.ts#rollupParts for why the
// computed paths are not).
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requirePermission("record_performance");
    await assertPerfKpiVisible(pool, actor, params.id);
    const b = await req.json();
    const yearNo = Number(b.yearNo);
    const quarterNo = Number(b.quarterNo);
    if (!(yearNo >= 1 && yearNo <= 5) || !(quarterNo >= 1 && quarterNo <= 4)) {
      return NextResponse.json({ error: "Invalid yearNo/quarterNo" }, { status: 400 });
    }
    if (!b.issue?.trim() || !b.solution?.trim()) {
      return NextResponse.json(
        { error: "issue and solution are required" },
        { status: 400 },
      );
    }

    const [kpiRows] = await pool.query<RowDataPacket[]>(
      `SELECT k.has_children, k.unit, k.variable1_name AS variable1Name,
              k.record_id AS recordId, k.committee_id AS committeeId,
              r.status AS recordStatus,
              COALESCE(p.is_open, 0) AS isOpen,
              EXISTS (SELECT 1 FROM data_source_link l
                       WHERE l.library_kpi_id = k.source_kpi_id
                         AND l.mappings IS NOT NULL) AS fedDirectly
       FROM perf_kpi k
       JOIN performance_record r ON r.id = k.record_id
       LEFT JOIN performance_record_period p
         ON p.record_id = k.record_id AND p.year_no = ? AND p.quarter_no = ?
       WHERE k.id = ?`,
      [yearNo, quarterNo, params.id],
    );
    if (kpiRows.length === 0) {
      return NextResponse.json({ error: "Performance KPI not found" }, { status: 404 });
    }
    if (kpiRows[0].recordStatus !== "active") {
      return NextResponse.json(
        { error: "This performance record is inactive or completed and is view-only" },
        { status: 409 },
      );
    }
    if (!kpiRows[0].isOpen) {
      return NextResponse.json(
        { error: "This recording period is closed" },
        { status: 409 },
      );
    }
    // Approval lock: once a KPI quarter is under review or approved, its data
    // (and its metrics') is read-only until it is sent back or reversed.
    const approvalState = await getApprovalState(pool, params.id, yearNo, quarterNo);
    const approvalLock = approvalLockForState(approvalState);
    // Identity comes from the session; position and system role are then read
    // from the DB against it. Nothing about the actor is taken from the body.
    const actorId: string = actor.facultyId;
    const position = await resolvePosition(pool, actorId, kpiRows[0].committeeId);
    const isAdmin = (await resolveSystemRole(pool, actorId)) === "admin";
    const stageRoles = resolveStageRoles(position, isAdmin);
    // The lead (while submitted) and counselor (while forwarded) may still
    // correct the data they are reviewing; see canEditDespiteApprovalLock.
    if (approvalLock?.locked && !canEditDespiteApprovalLock(approvalState, stageRoles)) {
      return NextResponse.json(
        { error: approvalLock.label },
        { status: 409 },
      );
    }
    // A KPI a data source feeds is as computed as a rolled-up one: the form
    // hides its value/variable inputs and sends only Issue/Solution, and the
    // next feed run would overwrite a typed value anyway. Same test as the
    // fedBy flag in app/api/perf-kpis/[id] and recomputeKpiQuarter.
    const isFed = !!Number(kpiRows[0].fedDirectly);
    const isLeaf = !kpiRows[0].has_children;
    // Who saved this row comes from the session, never the body: the real
    // signed-in person, even while an admin is using "View as".
    const recordedBy = actor.realFacultyId;

    if (isFed) {
      // Keep the feed's value, variables and value_source; only record the
      // text. A fresh row is a placeholder the next feed run fills in (the
      // feed's upsert leaves issue/solution alone).
      await pool.query(
        `INSERT INTO perf_kpi_quarter_progress
           (perf_kpi_id, year_no, quarter_no, progress_value, is_computed, value_source,
            issue, solution, recorded_by, recorded_at)
         VALUES (?, ?, ?, NULL, 1, 'data_source', ?, ?, ?, CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE issue = VALUES(issue), solution = VALUES(solution),
           recorded_by = VALUES(recorded_by), recorded_at = CURRENT_TIMESTAMP`,
        [params.id, yearNo, quarterNo, b.issue.trim(), b.solution.trim(), recordedBy],
      );
    } else if (isLeaf) {
      const usesVariables = !!kpiRows[0].variable1Name;
      const unit = kpiRows[0].unit as string | null;
      let value: number | null;
      let var1: number | null = null;
      let var2: number | null = null;

      if (usesVariables) {
        // Value is derived from the entered variables; the raw values are stored.
        var1 = numOrNull(b.variable1Value);
        var2 = numOrNull(b.variable2Value);
        if (var1 == null) {
          return NextResponse.json(
            { error: "Variable 1 is required" },
            { status: 400 },
          );
        }
        if (unitNeedsDivisor(unit) && var2 == null) {
          return NextResponse.json(
            { error: "Variable 2 is required for Percent/Ratio units" },
            { status: 400 },
          );
        }
        value = kpiValueFromVariables(unit, var1, var2);
      } else {
        // Legacy leaf KPI without variable definitions: direct value entry.
        // Record it as Variable 1 too, so every manual row carries the number it
        // was built from even when the KPI never declared variable names.
        value = numOrNull(b.progressValue);
        var1 = value;
      }

      await pool.query(
        `INSERT INTO perf_kpi_quarter_progress
           (perf_kpi_id, year_no, quarter_no, progress_value, variable1_value, variable2_value,
            is_computed, value_source, issue, solution, recorded_by, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'manual', ?, ?, ?, CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE progress_value = VALUES(progress_value),
           variable1_value = VALUES(variable1_value), variable2_value = VALUES(variable2_value),
           is_computed = 0, value_source = 'manual',
           issue = VALUES(issue), solution = VALUES(solution),
           recorded_by = VALUES(recorded_by), recorded_at = CURRENT_TIMESTAMP`,
        [params.id, yearNo, quarterNo, value, var1, var2, b.issue.trim(), b.solution.trim(), recordedBy],
      );
    } else {
      // Computed KPI: preserve the roll-up's progress_value, variables and
      // value_source — only update Issue. A fresh row is inserted as a roll-up
      // placeholder for recomputeKpiQuarter to fill in.
      await pool.query(
        `INSERT INTO perf_kpi_quarter_progress
           (perf_kpi_id, year_no, quarter_no, progress_value, is_computed, value_source,
            issue, solution, recorded_by, recorded_at)
         VALUES (?, ?, ?, NULL, 1, 'rollup', ?, ?, ?, CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE issue = VALUES(issue), solution = VALUES(solution),
           recorded_by = VALUES(recorded_by), recorded_at = CURRENT_TIMESTAMP`,
        [params.id, yearNo, quarterNo, b.issue.trim(), b.solution.trim(), recordedBy],
      );
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${KPI_QUARTER_PROGRESS_FIELDS}
       FROM perf_kpi_quarter_progress WHERE perf_kpi_id = ? ORDER BY year_no, quarter_no`,
      [params.id],
    );
    return NextResponse.json(rows);
  } catch (err) {
    return (
      actorErrorResponse(err) ??
      NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to save progress" },
        { status: 500 },
      )
    );
  }
}
