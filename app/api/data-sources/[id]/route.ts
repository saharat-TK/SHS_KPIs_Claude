import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { DATA_SOURCE_FROM, DATA_SOURCE_SELECT } from "@/lib/kpi/dataSourcesServer";
import { canDeleteDataSource, isDataSourceDeleteMode } from "@/lib/kpi/dataSources";
import { feedFromDataSource } from "@/lib/kpi/dataSourceFeed";
import { requirePermission, actorErrorResponse, requireActor } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const COLUMN_MAP: Record<string, string> = {
  name: "name",
  description: "description",
  committeeId: "committee_id",
  periodGrain: "period_grain",
  status: "status",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requireActor();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${DATA_SOURCE_SELECT} ${DATA_SOURCE_FROM} WHERE d.id = ?`,
      [params.id],
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load data source" },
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

    // Changing the grain would strand existing entries (a quarterly entry has a
    // quarter an annual source must not have), so only allow it while empty.
    if ("periodGrain" in body) {
      const [entries] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS n FROM data_source_entry WHERE data_source_id = ?",
        [params.id],
      );
      if (Number(entries[0].n) > 0) {
        return NextResponse.json(
          { error: "Cannot change the period grain once entries have been recorded" },
          { status: 409 },
        );
      }
    }

    const setClauses: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(COLUMN_MAP)) {
      if (key in body) {
        setClauses.push(`${column} = ?`);
        values.push(body[key] === "" ? null : body[key]);
      }
    }
    if (setClauses.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    values.push(params.id);

    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE data_source SET ${setClauses.join(", ")} WHERE id = ?`,
      values,
    );
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${DATA_SOURCE_SELECT} ${DATA_SOURCE_FROM} WHERE d.id = ?`,
      [params.id],
    );
    return NextResponse.json(rows[0]);
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update data source" },
      { status: 500 },
    );
  }
}

/** DELETE ?mode=data|structure|all[&year=2569]
 *
 *  - data: the entries (all, or one calendar year's); columns, links and the
 *    source stay.
 *  - structure: entries, columns and KPI links; the source stays, ready to be
 *    rebuilt.
 *  - all (the default): the whole source.
 *
 *  Whatever the mode, the entries go first and the feed then runs while the
 *  links still exist, so it clears the KPI values those entries produced in
 *  open, unlocked quarters (hand-entered values, closed periods and
 *  submitted/approved quarters are left alone; see applyLink). Only then are
 *  links, columns and the source removed. One transaction throughout.
 *
 *  Allowed for an admin or the source's creator (canDeleteDataSource). */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requireActor();
    const modeParam = req.nextUrl.searchParams.get("mode") ?? "all";
    if (!isDataSourceDeleteMode(modeParam)) {
      return NextResponse.json({ error: `Unknown delete mode "${modeParam}"` }, { status: 400 });
    }
    const mode = modeParam;
    const yearParam = req.nextUrl.searchParams.get("year");
    let year: number | null = null;
    if (yearParam != null && yearParam !== "") {
      year = Number(yearParam);
      if (mode !== "data") {
        return NextResponse.json(
          { error: "A year can only be given when deleting data only" },
          { status: 400 },
        );
      }
      if (!Number.isInteger(year)) {
        return NextResponse.json({ error: "Invalid year" }, { status: 400 });
      }
    }

    const id = Number(params.id);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [src] = await conn.query<RowDataPacket[]>(
        "SELECT id, created_by AS createdBy FROM data_source WHERE id = ? FOR UPDATE",
        [id],
      );
      if (src.length === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "Data source not found" }, { status: 404 });
      }
      if (!canDeleteDataSource(actor.role, actor.facultyId, src[0].createdBy)) {
        await conn.rollback();
        return NextResponse.json(
          { error: "Only an admin or the person who created this data source can delete it" },
          { status: 403 },
        );
      }

      if (year != null) {
        const [has] = await conn.query<RowDataPacket[]>(
          "SELECT 1 FROM data_source_entry WHERE data_source_id = ? AND year = ? LIMIT 1",
          [id, year],
        );
        if (has.length === 0) {
          await conn.rollback();
          return NextResponse.json(
            { error: `This data source has no entries for ${year}` },
            { status: 400 },
          );
        }
      }

      const [entryRes] = await conn.query<ResultSetHeader>(
        year != null
          ? "DELETE FROM data_source_entry WHERE data_source_id = ? AND year = ?"
          : "DELETE FROM data_source_entry WHERE data_source_id = ?",
        year != null ? [id, year] : [id],
      );
      // Before the links go: the feed finds what to clear through them.
      const feed = await feedFromDataSource(conn, id);

      let linksRemoved = 0;
      let columnsRemoved = 0;
      if (mode !== "data") {
        // Explicit: data_source_link may have no FK at all in this database.
        const [linkRes] = await conn.query<ResultSetHeader>(
          "DELETE FROM data_source_link WHERE data_source_id = ?",
          [id],
        );
        const [colRes] = await conn.query<ResultSetHeader>(
          "DELETE FROM data_source_column WHERE data_source_id = ?",
          [id],
        );
        linksRemoved = linkRes.affectedRows;
        columnsRemoved = colRes.affectedRows;
      }
      if (mode === "all") {
        await conn.query("DELETE FROM data_source WHERE id = ?", [id]);
      }

      await conn.commit();
      return NextResponse.json({
        id,
        mode,
        year,
        entriesRemoved: entryRes.affectedRows,
        columnsRemoved,
        linksRemoved,
        quartersCleared: feed.cleared,
        quartersSkipped: feed.skipped.length,
      });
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
      { error: err instanceof Error ? err.message : "Failed to delete data source" },
      { status: 500 },
    );
  }
}
