import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { PerformanceStatus } from "@/lib/types";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { isPerformanceStatus, recordDeleteBlockReason } from "@/lib/kpi/performanceRecordStatus";
import {
  HAS_RECORDED_PERFORMANCE_SQL,
  actorSeesHiddenRecords,
  withRecordedFlag,
} from "@/lib/kpi/performanceRecordSql";
import { requirePermission, actorErrorResponse, requireActor } from "@/lib/auth/session";
import { deleteRecordContents } from "@/lib/kpi/cascadeDelete";

export const dynamic = "force-dynamic";

const SELECT_FIELDS = `
  r.id, r.source_set_id AS sourceSetId, r.name,
  r.start_year AS startYear, r.end_year AS endYear, r.status,
  r.is_hidden AS isHidden,
  r.activated_by AS activatedBy, r.activated_at AS activatedAt,
  r.last_synced_at AS lastSyncedAt,
  (SELECT COUNT(*) FROM perf_kpi k WHERE k.record_id = r.id) AS kpiCount,
  ${HAS_RECORDED_PERFORMANCE_SQL} AS hasRecordedPerformance
`;

const COLUMN_MAP: Record<string, string> = {
  name: "name",
  status: "status",
  isHidden: "is_hidden",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requireActor();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${SELECT_FIELDS} FROM performance_record r WHERE r.id = ?`,
      [params.id],
    );
    // A hidden record answers non-admins exactly like a missing one.
    if (rows.length === 0 || (Number(rows[0].isHidden) === 1 && !actorSeesHiddenRecords(actor))) {
      return NextResponse.json({ error: "Performance record not found" }, { status: 404 });
    }
    return NextResponse.json(withRecordedFlag(rows[0]));
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load performance record" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requirePermission("configure_kpis");
    const body = await req.json();
    if ("status" in body && !isPerformanceStatus(body.status)) {
      return NextResponse.json({ error: "Invalid performance record status" }, { status: 400 });
    }
    if ("isHidden" in body && typeof body.isHidden !== "boolean") {
      return NextResponse.json({ error: "isHidden must be true or false" }, { status: 400 });
    }
    const setClauses: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(COLUMN_MAP)) {
      if (key in body) {
        setClauses.push(`${column} = ?`);
        values.push(key === "isHidden" ? (body[key] ? 1 : 0) : body[key]);
      }
    }
    if (setClauses.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    values.push(params.id);
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE performance_record SET ${setClauses.join(", ")} WHERE id = ?`,
      values,
    );
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: "Performance record not found" }, { status: 404 });
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${SELECT_FIELDS} FROM performance_record r WHERE r.id = ?`,
      [params.id],
    );
    return NextResponse.json(withRecordedFlag(rows[0]));
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update performance record" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requirePermission("configure_kpis");
    const id = Number(params.id);
    // Only an inactive record with nothing recorded against it may go. The
    // record row and its perf_kpi / perf_metric rows are locked before the
    // check: progress and approval inserts need those parent rows (FK checks),
    // so nothing can be recorded between the check and the delete.
    // Everything under the record goes explicitly, leaf first: a cascade more
    // than one level deep is unreliable here (see lib/kpi/cascadeDelete.ts).
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [found] = await conn.query<RowDataPacket[]>(
        `SELECT r.status, ${HAS_RECORDED_PERFORMANCE_SQL} AS hasRecordedPerformance
           FROM performance_record r WHERE r.id = ? FOR UPDATE`,
        [id],
      );
      if (found.length === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "Performance record not found" }, { status: 404 });
      }
      await conn.query("SELECT id FROM perf_kpi WHERE record_id = ? FOR UPDATE", [id]);
      await conn.query(
        `SELECT m.id FROM perf_metric m JOIN perf_kpi k ON k.id = m.perf_kpi_id
          WHERE k.record_id = ? FOR UPDATE`,
        [id],
      );
      const blocked = recordDeleteBlockReason(
        withRecordedFlag(found[0] as { status: PerformanceStatus; hasRecordedPerformance: unknown }),
      );
      if (blocked) {
        await conn.rollback();
        return NextResponse.json({ error: blocked }, { status: 409 });
      }
      await deleteRecordContents(conn, id);
      const [result] = await conn.query<ResultSetHeader>(
        "DELETE FROM performance_record WHERE id = ? AND status = 'inactive'",
        [id],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        return NextResponse.json(
          { error: "Only inactive records can be deleted" },
          { status: 409 },
        );
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return NextResponse.json({ id });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete performance record" },
      { status: 500 },
    );
  }
}
