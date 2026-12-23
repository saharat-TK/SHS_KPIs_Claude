// Bulk KPI creation (POST) and editing (PATCH) — the write half of the set
// page's Batch Add and Batch Edit grids.
//
// This exists rather than looping the single-create POST so the batch lands
// whole or not at all: every row is validated up front and inserted in one
// statement inside one transaction. The rows are drafts (see
// lib/kpi/libraryKpiInsert.ts), so nothing is synced to performance records
// here — each KPI joins them on its first save in the KPI editor.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import {
  LIBRARY_KPI_INSERT_COLUMNS,
  libraryKpiInsertValues,
} from "@/lib/kpi/libraryKpiInsert";
import {
  KPI_BATCH_MAX_ROWS,
  kpiBatchRowError,
  normalizeKpiBatchRow,
  toKpiCreateInput,
  type KpiBatchLookups,
} from "@/lib/kpi/kpiBatch";
import { loadEdpexCatalog } from "@/lib/kpi/edpexServer";
import { requirePermission, actorErrorResponse } from "@/lib/auth/session";
import { syncInheritedMetricTargetsForKpi } from "@/lib/kpi/targetInheritance";
import { normaliseKpiRanking, type RankingCategoryLike } from "@/lib/kpi/ranking";
import { syncActiveRecordsForSet } from "@/lib/kpi/performance";

export const dynamic = "force-dynamic";

// The same lookups the grid validated against, read fresh: a category or
// committee deleted since the page loaded must not slip in.
async function loadBatchLookups(setId: number): Promise<KpiBatchLookups> {
  const [[kpiTypes], [categories], [committees], [units]] = await Promise.all([
    pool.query<RowDataPacket[]>("SELECT id, kpi_type_name AS label FROM kpi_type"),
    pool.query<RowDataPacket[]>(
      "SELECT id, kpi_type AS kpiType, name AS label, sort_order AS sortOrder FROM kpi_categories WHERE set_id = ? ORDER BY sort_order, id",
      [setId],
    ),
    pool.query<RowDataPacket[]>("SELECT id, name FROM committees"),
    pool.query<RowDataPacket[]>("SELECT unit_name_en AS name FROM units"),
  ]);
  return {
    kpiTypes,
    categories,
    committees,
    edpex: await loadEdpexCatalog(pool),
    units: units.map((u) => String(u.name)),
  } as unknown as KpiBatchLookups;
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission("configure_kpis");
    const b = await req.json();
    const setId = Number(b.setId);
    if (!Number.isInteger(setId) || setId <= 0) {
      return NextResponse.json({ error: "setId is required" }, { status: 400 });
    }
    const raw: unknown[] = Array.isArray(b.rows) ? b.rows : [];
    if (raw.length === 0) {
      return NextResponse.json({ error: "No KPIs to create" }, { status: 400 });
    }
    if (raw.length > KPI_BATCH_MAX_ROWS) {
      return NextResponse.json(
        { error: `A batch is limited to ${KPI_BATCH_MAX_ROWS} KPIs at a time` },
        { status: 400 },
      );
    }

    const [sets] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM strategic_set WHERE id = ?",
      [setId],
    );
    if (sets.length === 0) {
      return NextResponse.json({ error: "Strategic set not found" }, { status: 404 });
    }

    const lookups = await loadBatchLookups(setId);

    const rows = raw.map(normalizeKpiBatchRow);
    const errors = rows
      .map((row, i) => {
        const error = kpiBatchRowError(row, lookups);
        return error ? `Row ${i + 1}: ${error}` : null;
      })
      .filter((e): e is string => e !== null);
    if (errors.length > 0) {
      // The client previews with the same rules, so reaching here means the
      // lookups changed underneath it. Name the rows so they stay findable.
      const more = errors.length > 3 ? ` (and ${errors.length - 3} more)` : "";
      return NextResponse.json(
        { error: errors.slice(0, 3).join("; ") + more, rowErrors: errors },
        { status: 400 },
      );
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [maxRow] = await conn.query<RowDataPacket[]>(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM library_kpi WHERE set_id = ?",
        [setId],
      );
      const firstSort = Number(maxRow[0]?.next ?? 1);
      const inputs = rows.map((row) => toKpiCreateInput(row, lookups));
      const values = inputs.map((input, i) =>
        libraryKpiInsertValues(setId, input, firstSort + i),
      );

      const [ins] = await conn.query<ResultSetHeader>(
        `INSERT INTO library_kpi (${LIBRARY_KPI_INSERT_COLUMNS}) VALUES ?`,
        [values],
      );

      // Annual targets need the new ids. Read them back by the sort_order each
      // row was given — unique within this transaction's range — rather than
      // trusting insertId to be the first of a consecutive block.
      if (inputs.some((input) => input.annualTargets.length > 0)) {
        const [created] = await conn.query<RowDataPacket[]>(
          "SELECT id, sort_order AS sortOrder FROM library_kpi WHERE set_id = ? AND sort_order BETWEEN ? AND ?",
          [setId, firstSort, firstSort + inputs.length - 1],
        );
        const idBySort = new Map(created.map((r) => [Number(r.sortOrder), Number(r.id)]));
        const targetValues = inputs.flatMap((input, i) => {
          const kpiId = idBySort.get(firstSort + i);
          return kpiId == null
            ? []
            : input.annualTargets.map((t) => [kpiId, t.yearNo, t.targetValue]);
        });
        if (targetValues.length > 0) {
          await conn.query(
            "INSERT INTO library_kpi_annual_target (kpi_id, year_no, target_value) VALUES ?",
            [targetValues],
          );
        }
      }
      await conn.commit();
      return NextResponse.json(
        { inserted: ins.affectedRows ?? values.length },
        { status: 201 },
      );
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
      { error: err instanceof Error ? err.message : "Failed to create KPIs" },
      { status: 500 },
    );
  }
}

/** Batch Edit's save: update the changed KPIs of one set, all or nothing.
 *  Body: { setId, rows: [{ id, ...KpiBatchRow }] }. Each row is checked with the
 *  same rules as Batch Add (kpiBatchRowError). Draft KPIs stay drafts —
 *  publishing is the single-KPI editor's job — and published ones reach active
 *  performance records through the usual sync. */
export async function PATCH(req: NextRequest) {
  try {
    await requirePermission("configure_kpis");
    const b = await req.json();
    const setId = Number(b.setId);
    if (!Number.isInteger(setId) || setId <= 0) {
      return NextResponse.json({ error: "setId is required" }, { status: 400 });
    }
    const raw: unknown[] = Array.isArray(b.rows) ? b.rows : [];
    if (raw.length === 0) {
      return NextResponse.json({ error: "No KPIs to update" }, { status: 400 });
    }
    if (raw.length > KPI_BATCH_MAX_ROWS) {
      return NextResponse.json(
        { error: `A batch is limited to ${KPI_BATCH_MAX_ROWS} KPIs at a time` },
        { status: 400 },
      );
    }
    const ids = raw.map((r) => Number((r as { id?: unknown } | null)?.id));
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
      return NextResponse.json({ error: "Every row needs a KPI id" }, { status: 400 });
    }
    if (new Set(ids).size !== ids.length) {
      return NextResponse.json({ error: "A KPI appears more than once" }, { status: 400 });
    }

    // Every KPI must belong to this set; their current 5-year targets tell us
    // which ones need sub-KPI target inheritance re-run.
    const [owned] = await pool.query<RowDataPacket[]>(
      "SELECT id, five_year_target AS fiveYearTarget, unit, ranking_number AS rankingNumber FROM library_kpi WHERE set_id = ? AND id IN (?)",
      [setId, ids],
    );
    if (owned.length !== ids.length) {
      return NextResponse.json(
        { error: "Some of these KPIs are not in this strategic set" },
        { status: 404 },
      );
    }
    const priorFiveYear = new Map(
      owned.map((r) => [Number(r.id), r.fiveYearTarget == null ? null : Number(r.fiveYearTarget)]),
    );
    const priorRankingNumber = new Map(
      owned.map((r) => [Number(r.id), r.rankingNumber == null ? null : Number(r.rankingNumber)]),
    );

    const base = await loadBatchLookups(setId);
    // A KPI may keep a unit that has since left the admin list.
    const lookups: KpiBatchLookups = {
      ...base,
      units: [...new Set([...(base.units ?? []), ...owned.map((r) => r.unit).filter(Boolean)])],
    };
    const rows = raw.map(normalizeKpiBatchRow);
    const errors = rows
      .map((row, i) => {
        const error = kpiBatchRowError(row, lookups);
        return error ? `${row.name.trim() || `Row ${i + 1}`}: ${error}` : null;
      })
      .filter((e): e is string => e !== null);
    if (errors.length > 0) {
      const more = errors.length > 3 ? ` (and ${errors.length - 3} more)` : "";
      return NextResponse.json(
        { error: errors.slice(0, 3).join("; ") + more, rowErrors: errors },
        { status: 400 },
      );
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const [i, row] of rows.entries()) {
        const kpiId = ids[i];
        const input = toKpiCreateInput(row, lookups);
        const ranking = normaliseKpiRanking({
          kpiType: input.kpiType,
          categoryId: input.categoryId,
          routineCategoryId: input.routineCategoryId,
          rankingNumber: priorRankingNumber.get(kpiId) ?? null,
          categories: lookups.categories as RankingCategoryLike[],
          kpiTypes: lookups.kpiTypes,
          clearIfUncategorised: true,
        });
        const ranked = ranking.ok
          ? ranking.value
          : {
              categoryId: input.categoryId,
              routineCategoryId: input.routineCategoryId,
              rankingCode: null,
              rankingNumber: null,
            };
        // is_draft is deliberately not written: see the doc comment above.
        // Nor is description: the grid does not show it, so it is left as is.
        await conn.query(
          `UPDATE library_kpi
              SET name = ?, kpi_type = ?, category_id = ?,
                  routine_category_id = ?, ranking_code = ?, ranking_number = ?,
                  committee_id = ?, edpex_topic_id = ?,
                  edpex_area_id = ?, edpex_indicator_code = ?, unit = ?,
                  five_year_target = ?
            WHERE id = ? AND set_id = ?`,
          [
            input.name, input.kpiType, ranked.categoryId,
            ranked.routineCategoryId, ranked.rankingCode, ranked.rankingNumber,
            input.committeeId, input.edpexTopicId,
            input.edpexAreaId, input.edpexIndicatorCode, input.unit,
            input.fiveYearTarget,
            kpiId, setId,
          ],
        );
        // The row carries all five years, so it replaces them outright.
        await conn.query("DELETE FROM library_kpi_annual_target WHERE kpi_id = ?", [kpiId]);
        if (input.annualTargets.length > 0) {
          await conn.query(
            "INSERT INTO library_kpi_annual_target (kpi_id, year_no, target_value) VALUES ?",
            [input.annualTargets.map((t) => [kpiId, t.yearNo, t.targetValue])],
          );
        }
        if (priorFiveYear.get(kpiId) !== input.fiveYearTarget) {
          await syncInheritedMetricTargetsForKpi(conn, kpiId);
        }
      }
      await syncActiveRecordsForSet(conn, setId);
      await conn.commit();
      return NextResponse.json({ updated: rows.length });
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
      { error: err instanceof Error ? err.message : "Failed to update KPIs" },
      { status: 500 },
    );
  }
}
