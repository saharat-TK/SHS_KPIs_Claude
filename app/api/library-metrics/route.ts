import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { LIBRARY_METRIC_FIELDS } from "@/lib/kpi/fields";
import { syncActiveRecordsForSet, setIdForKpi } from "@/lib/kpi/performance";
import { validateWeight } from "@/lib/kpi/weight";
import { normaliseSeriesId } from "@/lib/kpi/series";
import { requirePermission, actorErrorResponse, requireActor } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const TARGET_MODES = new Set(["none", "inherit_parent", "manual"]);
const targetModeOf = (value: unknown) =>
  typeof value === "string" && TARGET_MODES.has(value) ? value : "manual";

export async function GET(req: NextRequest) {
  try {
    await requireActor();
    const kpiId = req.nextUrl.searchParams.get("kpiId");
    if (!kpiId) {
      return NextResponse.json({ error: "kpiId is required" }, { status: 400 });
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${LIBRARY_METRIC_FIELDS} FROM library_metric m WHERE m.kpi_id = ? ORDER BY m.sort_order, m.id`,
      [kpiId],
    );
    return NextResponse.json(rows);
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load metrics" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission("configure_kpis");
    const b = await req.json();
    if (!b.kpiId) {
      return NextResponse.json({ error: "kpiId is required" }, { status: 400 });
    }
    if (!b.name || !b.name.trim()) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    const weight = validateWeight(b.weight);
    if (typeof weight !== "number") {
      return NextResponse.json({ error: weight.error }, { status: 400 });
    }
    const seriesCheck = normaliseSeriesId(b.seriesId);
    if (!seriesCheck.ok) {
      return NextResponse.json({ error: seriesCheck.error }, { status: 400 });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (seriesCheck.value) {
        const [dupSeries] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM library_metric WHERE kpi_id = ? AND series_id = ?",
          [b.kpiId, seriesCheck.value],
        );
        if (dupSeries.length > 0) {
          await conn.rollback();
          return NextResponse.json(
            { error: "Another sub-KPI under this KPI is already linked to this series" },
            { status: 409 },
          );
        }
      }
      const [maxRow] = await conn.query<RowDataPacket[]>(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM library_metric WHERE kpi_id = ?",
        [b.kpiId],
      );
      const sortOrder = b.sortOrder ?? maxRow[0]?.next ?? 1;

      const [ins] = await conn.query<ResultSetHeader>(
        `INSERT INTO library_metric
           (kpi_id, series_id, name, catalog_code, description, category_id, data_collect_method,
            collection_period, data_source_url, committee_id, person_in_charge_id,
            weight, unit, five_year_target, target_mode, threshold_green, threshold_amber, sort_order)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          b.kpiId,
          seriesCheck.value ?? randomUUID(),
          b.name.trim(),
          b.catalogCode?.trim() || null,
          b.description?.trim() || null,
          b.categoryId || null,
          b.dataCollectMethod?.trim() || null,
          b.collectionPeriod || "every_quarter",
          b.dataSourceUrl?.trim() || null,
          b.committeeId || null,
          b.personInChargeId || null,
          weight,
          b.unit?.trim() || null,
          b.fiveYearTarget ?? null,
          targetModeOf(b.targetMode),
          b.thresholdGreen ?? null,
          b.thresholdAmber ?? null,
          sortOrder,
        ],
      );
      // Propagate the new sub-KPI to every active performance record.
      await syncActiveRecordsForSet(conn, await setIdForKpi(conn, Number(b.kpiId)));
      await conn.commit();

      const [created] = await conn.query<RowDataPacket[]>(
        `SELECT ${LIBRARY_METRIC_FIELDS} FROM library_metric m WHERE m.id = ?`,
        [ins.insertId],
      );
      return NextResponse.json(created[0], { status: 201 });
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
      { error: err instanceof Error ? err.message : "Failed to create metric" },
      { status: 500 },
    );
  }
}
