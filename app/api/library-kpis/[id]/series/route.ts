import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import { normaliseSeriesId } from "@/lib/kpi/series";
import { syncActiveRecordsForSet } from "@/lib/kpi/performance";
import { requirePermission, actorErrorResponse } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requirePermission("configure_kpis");
    const kpiId = Number(params.id);
    if (!Number.isInteger(kpiId) || kpiId <= 0) {
      return NextResponse.json({ error: "Invalid KPI id" }, { status: 400 });
    }
    const body = await req.json();
    const isUnlink = body?.seriesId === "new";
    let nextSeriesId: string;
    if (isUnlink) {
      nextSeriesId = randomUUID();
    } else {
      const checked = normaliseSeriesId(body?.seriesId);
      if (!checked.ok || !checked.value) {
        return NextResponse.json(
          { error: checked.ok ? "seriesId is required" : checked.error },
          { status: 400 },
        );
      }
      nextSeriesId = checked.value;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        "SELECT id, set_id AS setId, series_id AS seriesId FROM library_kpi WHERE id = ?",
        [kpiId],
      );
      if (rows.length === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "KPI not found" }, { status: 404 });
      }
      const setId = Number(rows[0].setId);

      if (!isUnlink) {
        const [existsOther] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM library_kpi WHERE series_id = ? AND set_id <> ? LIMIT 1",
          [nextSeriesId, setId],
        );
        if (existsOther.length === 0) {
          await conn.rollback();
          return NextResponse.json(
            { error: "Target KPI series was not found in another strategic set" },
            { status: 404 },
          );
        }
        const [dupInSet] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM library_kpi WHERE set_id = ? AND series_id = ? AND id <> ? LIMIT 1",
          [setId, nextSeriesId, kpiId],
        );
        if (dupInSet.length > 0) {
          await conn.rollback();
          return NextResponse.json(
            { error: "Another KPI in this strategic set is already linked to this KPI series" },
            { status: 409 },
          );
        }
      }

      // is_draft is deliberately untouched: linking continuity does not publish a draft.
      await conn.query("UPDATE library_kpi SET series_id = ? WHERE id = ?", [
        nextSeriesId,
        kpiId,
      ]);
      await syncActiveRecordsForSet(conn, setId);
      await conn.commit();
      return NextResponse.json({ id: kpiId, seriesId: nextSeriesId });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update KPI continuity" },
      { status: 500 },
    );
  }
}
