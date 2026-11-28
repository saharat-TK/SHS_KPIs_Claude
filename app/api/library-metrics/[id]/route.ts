import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { LIBRARY_METRIC_FIELDS } from "@/lib/kpi/fields";
import {
  syncActiveRecordsForSet,
  setIdForMetric,
  activeRecordsHaveMetricProgress,
} from "@/lib/kpi/performance";
import { validateWeight } from "@/lib/kpi/weight";
import { requirePermission, actorErrorResponse, requireActor } from "@/lib/auth/session";
import { deleteLibraryMetrics } from "@/lib/kpi/cascadeDelete";

export const dynamic = "force-dynamic";

const COLUMN_MAP: Record<string, string> = {
  name: "name",
  catalogCode: "catalog_code",
  description: "description",
  categoryId: "category_id",
  dataCollectMethod: "data_collect_method",
  collectionPeriod: "collection_period",
  dataSourceUrl: "data_source_url",
  committeeId: "committee_id",
  personInChargeId: "person_in_charge_id",
  weight: "weight",
  unit: "unit",
  fiveYearTarget: "five_year_target",
  targetMode: "target_mode",
  thresholdGreen: "threshold_green",
  thresholdAmber: "threshold_amber",
  sortOrder: "sort_order",
};

const NULLABLE_TEXT = new Set([
  "catalogCode",
  "description",
  "dataCollectMethod",
  "dataSourceUrl",
  "unit",
  "categoryId",
  "committeeId",
  "personInChargeId",
]);

const TARGET_MODES = new Set(["none", "inherit_parent", "manual"]);

function normalizePatchValue(key: string, value: unknown) {
  if (key === "targetMode") {
    return typeof value === "string" && TARGET_MODES.has(value) ? value : "manual";
  }
  return NULLABLE_TEXT.has(key)
    ? (typeof value === "string" ? value.trim() : value) || null
    : value;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requireActor();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${LIBRARY_METRIC_FIELDS} FROM library_metric m WHERE m.id = ?`,
      [params.id],
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Metric not found" }, { status: 404 });
    }
    const [targets] = await pool.query<RowDataPacket[]>(
      "SELECT year_no AS yearNo, target_value AS targetValue FROM library_metric_annual_target WHERE metric_id = ? ORDER BY year_no",
      [params.id],
    );
    return NextResponse.json({ ...rows[0], annualTargets: targets });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load metric" },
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
    if ("weight" in body) {
      const weight = validateWeight(body.weight);
      if (typeof weight !== "number") {
        return NextResponse.json({ error: weight.error }, { status: 400 });
      }
      body.weight = weight;
    }
    const setClauses: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(COLUMN_MAP)) {
      if (key in body) {
        setClauses.push(`${column} = ?`);
        const v = body[key];
        values.push(normalizePatchValue(key, v));
      }
    }
    if (setClauses.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    values.push(params.id);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query<ResultSetHeader>(
        `UPDATE library_metric SET ${setClauses.join(", ")} WHERE id = ?`,
        values,
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "Metric not found" }, { status: 404 });
      }
      // Reflect the edit (incl. weight → roll-up) on active performance records.
      await syncActiveRecordsForSet(conn, await setIdForMetric(conn, Number(params.id)));
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${LIBRARY_METRIC_FIELDS} FROM library_metric m WHERE m.id = ?`,
      [params.id],
    );
    return NextResponse.json(rows[0]);
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update metric" },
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
    const metricId = Number(params.id);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Guard: don't discard entered progress in an active record.
      if (await activeRecordsHaveMetricProgress(conn, metricId)) {
        await conn.rollback();
        return NextResponse.json(
          {
            error:
              "Can't delete: an active performance record already has recorded progress for this sub-KPI. Close or adjust that record first.",
          },
          { status: 409 },
        );
      }

      const setId = await setIdForMetric(conn, metricId);
      // Its data-source links go explicitly: data_source_link may have no FK.
      const deleted = await deleteLibraryMetrics(conn, [metricId]);
      if (deleted === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "Metric not found" }, { status: 404 });
      }
      await syncActiveRecordsForSet(conn, setId);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return NextResponse.json({ id: metricId });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete metric" },
      { status: 500 },
    );
  }
}
