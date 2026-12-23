import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { LIBRARY_KPI_FIELDS, toLibraryKpiRow } from "@/lib/kpi/fields";
import {
  syncActiveRecordsForSet,
  setIdForKpi,
  activeRecordsHaveKpiProgress,
} from "@/lib/kpi/performance";
import { syncInheritedMetricTargetsForKpi } from "@/lib/kpi/targetInheritance";
import { isCalculationType } from "@/lib/types";
import { edpexAreaFitsTopic, normaliseEdpex } from "@/lib/kpi/edpex";
import { loadEdpexCatalog } from "@/lib/kpi/edpexServer";
import {
  normaliseKpiRanking,
  type RankingCategoryLike,
  type RankingKpiTypeLike,
} from "@/lib/kpi/ranking";
import { requirePermission, actorErrorResponse, requireActor } from "@/lib/auth/session";
import { deleteLibraryKpis } from "@/lib/kpi/cascadeDelete";

export const dynamic = "force-dynamic";

// TS field -> DB column for dynamic PATCH. set_id is immutable.
const COLUMN_MAP: Record<string, string> = {
  name: "name",
  description: "description",
  categoryId: "category_id",
  routineCategoryId: "routine_category_id",
  edpexTopicId: "edpex_topic_id",
  edpexAreaId: "edpex_area_id",
  edpexIndicatorCode: "edpex_indicator_code",
  kpiType: "kpi_type",
  rankingCode: "ranking_code",
  rankingNumber: "ranking_number",
  dataCollectMethod: "data_collect_method",
  collectionPeriod: "collection_period",
  dataSourceUrl: "data_source_url",
  committeeId: "committee_id",
  personInChargeId: "person_in_charge_id",
  weight: "weight",
  unit: "unit",
  fiveYearTarget: "five_year_target",
  calculationType: "calculation_type",
  calculationLogic: "calculation_logic",
  formulaId: "formula_id",
  thresholdGreen: "threshold_green",
  thresholdAmber: "threshold_amber",
  quarterlyTargetMode: "quarterly_target_mode",
  variable1Name: "variable1_name",
  variable1Unit: "variable1_unit",
  variable2Name: "variable2_name",
  variable2Unit: "variable2_unit",
  sortOrder: "sort_order",
};

// Columns that are nullable text — blank/whitespace collapses to NULL.
const NULLABLE_TEXT = new Set([
  "description",
  "dataCollectMethod",
  "dataSourceUrl",
  "unit",
  "calculationLogic",
  "categoryId",
  "routineCategoryId",
  "edpexTopicId",
  "edpexAreaId",
  "edpexIndicatorCode",
  "rankingCode",
  "committeeId",
  "personInChargeId",
  "variable1Name",
  "variable1Unit",
  "variable2Name",
  "variable2Unit",
]);

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requireActor();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${LIBRARY_KPI_FIELDS} FROM library_kpi k WHERE k.id = ?`,
      [params.id],
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "KPI not found" }, { status: 404 });
    }
    const [targets] = await pool.query<RowDataPacket[]>(
      "SELECT year_no AS yearNo, target_value AS targetValue FROM library_kpi_annual_target WHERE kpi_id = ? ORDER BY year_no",
      [params.id],
    );
    return NextResponse.json({ ...toLibraryKpiRow(rows[0]), annualTargets: targets });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load KPI" },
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
    if ("calculationType" in body && !isCalculationType(body.calculationType)) {
      return NextResponse.json(
        { error: `Unknown calculationType: ${body.calculationType}` },
        { status: 400 },
      );
    }
    // The EdPEx fields are validated together: a patch carrying only some of
    // topic / area / indicator code is completed from the stored row, then all
    // three are written. A topic-only patch drops a stored area that no longer
    // fits it; an area change re-checks the stored indicator code.
    if ("edpexTopicId" in body || "edpexAreaId" in body || "edpexIndicatorCode" in body) {
      const [current] = await pool.query<RowDataPacket[]>(
        `SELECT edpex_topic_id AS edpexTopicId, edpex_area_id AS edpexAreaId,
                edpex_indicator_code AS edpexIndicatorCode
           FROM library_kpi WHERE id = ?`,
        [params.id],
      );
      const catalog = await loadEdpexCatalog(pool);
      const topicId = "edpexTopicId" in body ? body.edpexTopicId : current[0]?.edpexTopicId;
      const storedArea = current[0]?.edpexAreaId ?? null;
      const areaId =
        "edpexAreaId" in body
          ? body.edpexAreaId
          : edpexAreaFitsTopic(catalog, storedArea, topicId)
            ? storedArea
            : null;
      const indicatorCode =
        "edpexIndicatorCode" in body
          ? body.edpexIndicatorCode
          : current[0]?.edpexIndicatorCode ?? null;
      const edpex = normaliseEdpex(
        { edpexTopicId: topicId, edpexAreaId: areaId, edpexIndicatorCode: indicatorCode },
        catalog,
      );
      if (!edpex.ok) {
        return NextResponse.json({ error: edpex.error }, { status: 400 });
      }
      Object.assign(body, edpex.value);
    }
    if (
      "kpiType" in body ||
      "categoryId" in body ||
      "routineCategoryId" in body ||
      "rankingNumber" in body ||
      "rankingCode" in body
    ) {
      const [current] = await pool.query<RowDataPacket[]>(
        `SELECT set_id AS setId, kpi_type AS kpiType, category_id AS categoryId,
                routine_category_id AS routineCategoryId, ranking_number AS rankingNumber
           FROM library_kpi WHERE id = ?`,
        [params.id],
      );
      if (current.length === 0) {
        return NextResponse.json({ error: "KPI not found" }, { status: 404 });
      }
      const row = current[0];
      const [catRows] = await pool.query<RowDataPacket[]>(
        `SELECT id, kpi_type AS kpiType, name AS label, sort_order AS sortOrder
           FROM kpi_categories WHERE set_id = ? ORDER BY sort_order, id`,
        [row.setId],
      );
      const [typeRows] = await pool.query<RowDataPacket[]>(
        "SELECT id, kpi_type_name AS kpiTypeName FROM kpi_type",
      );
      const ranking = normaliseKpiRanking({
        kpiType: "kpiType" in body ? body.kpiType : row.kpiType,
        categoryId: "categoryId" in body ? body.categoryId : row.categoryId,
        routineCategoryId:
          "routineCategoryId" in body ? body.routineCategoryId : row.routineCategoryId,
        rankingNumber:
          "rankingNumber" in body ? body.rankingNumber : row.rankingNumber,
        categories: catRows as RankingCategoryLike[],
        kpiTypes: typeRows as RankingKpiTypeLike[],
        clearIfUncategorised: !("rankingNumber" in body),
      });
      if (!ranking.ok) {
        return NextResponse.json({ error: ranking.error }, { status: 400 });
      }
      Object.assign(body, ranking.value);
    }
    const setClauses: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(COLUMN_MAP)) {
      if (key in body) {
        setClauses.push(`${column} = ?`);
        const v = body[key];
        values.push(
          NULLABLE_TEXT.has(key)
            ? (typeof v === "string" ? v.trim() : v) || null
            : v,
        );
      }
    }
    if (setClauses.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    // The editor's Save is the only caller, and its first save is what
    // publishes a draft: clear the flag so the sync below copies the KPI into
    // active performance records.
    setClauses.push("is_draft = 0");
    values.push(params.id);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query<ResultSetHeader>(
        `UPDATE library_kpi SET ${setClauses.join(", ")} WHERE id = ?`,
        values,
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "KPI not found" }, { status: 404 });
      }
      if ("fiveYearTarget" in body) {
        await syncInheritedMetricTargetsForKpi(conn, Number(params.id));
      }
      // Reflect the edit on every active performance record for this set.
      await syncActiveRecordsForSet(conn, await setIdForKpi(conn, Number(params.id)));
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${LIBRARY_KPI_FIELDS} FROM library_kpi k WHERE k.id = ?`,
      [params.id],
    );
    return NextResponse.json(toLibraryKpiRow(rows[0]));
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update KPI" },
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
    const kpiId = Number(params.id);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Guard: don't discard entered progress in an active record.
      if (await activeRecordsHaveKpiProgress(conn, kpiId)) {
        await conn.rollback();
        return NextResponse.json(
          {
            error:
              "Can't delete: an active performance record already has recorded progress for this KPI (or its sub-KPIs). Close or adjust that record first.",
          },
          { status: 409 },
        );
      }

      const setId = await setIdForKpi(conn, kpiId);
      // Sub-KPIs, targets and data-source links go explicitly — see
      // lib/kpi/cascadeDelete.ts for why the FK cascade isn't enough.
      const deleted = await deleteLibraryKpis(conn, [kpiId]);
      if (deleted === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "KPI not found" }, { status: 404 });
      }
      // Remove it from active records too.
      await syncActiveRecordsForSet(conn, setId);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return NextResponse.json({ id: kpiId });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete KPI" },
      { status: 500 },
    );
  }
}
