import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import {
  ENTRY_FROM,
  ENTRY_SELECT,
  checkEntryWriteAccess,
  createEntryCalculationWriter,
  createEntryRowMapper,
  errorResponse,
  lockDataSource,
  loadSourceShape,
  loadSourceColumns,
  loadRefChecker,
  resolveColumnOptions,
} from "@/lib/kpi/dataSourcesServer";
import { normalizeEntryPeriod, validateEntryValues } from "@/lib/kpi/dataSources";
import { feedFromDataSource } from "@/lib/kpi/dataSourceFeed";
import { requireActor } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await requireActor();
    const year = req.nextUrl.searchParams.get("year");
    const quarter = req.nextUrl.searchParams.get("quarter");

    const where = ["e.data_source_id = ?"];
    const values: unknown[] = [params.id];
    if (year) {
      where.push("e.year = ?");
      values.push(Number(year));
    }
    if (quarter) {
      where.push("e.quarter = ?");
      values.push(Number(quarter));
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ${ENTRY_SELECT} ${ENTRY_FROM}
        WHERE ${where.join(" AND ")}
        ORDER BY e.year DESC, e.quarter DESC, e.id DESC`,
      values,
    );
    const mapRow = createEntryRowMapper(await loadSourceColumns(pool, params.id));
    return NextResponse.json(rows.map(mapRow));
  } catch (err) {
    return errorResponse(err, "Failed to load entries");
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requireActor();
    const b = await req.json();

    // Write and re-feed in one transaction: a feed failure must not leave the
    // entry saved but the KPIs it feeds stale.
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockDataSource(conn, params.id);
      const source = await loadSourceShape(conn, params.id);
      if (!source || source.columns.length === 0) {
        await conn.rollback();
        return source
          ? NextResponse.json({ error: "Define this data source's columns before recording data" }, { status: 409 })
          : NextResponse.json({ error: "Data source not found" }, { status: 404 });
      }
      const denied = await checkEntryWriteAccess(conn, source, actor.facultyId, actor.role);
      if (denied) {
        await conn.rollback();
        return NextResponse.json({ error: denied }, { status: 403 });
      }

      const { year, quarter } = normalizeEntryPeriod(source.periodGrain, b.year, b.quarter);
      const columns = await resolveColumnOptions(conn, source.columns);
      const values = validateEntryValues(columns, b.values ?? {});
      (await loadRefChecker(conn, source.columns))(values);
      const calculate = createEntryCalculationWriter(source.columns);
      const [ins] = await conn.query<ResultSetHeader>(
        `INSERT INTO data_source_entry
           (data_source_id, year, quarter, values_json, calculated_values, note, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          params.id,
          year,
          quarter,
          JSON.stringify(values),
          calculate(values),
          b.note?.trim() || null,
          actor.facultyId,
        ],
      );
      await feedFromDataSource(conn, source.id);
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT ${ENTRY_SELECT} ${ENTRY_FROM} WHERE e.id = ?`,
        [ins.insertId],
      );
      await conn.commit();
      return NextResponse.json(createEntryRowMapper(source.columns)(rows[0]), { status: 201 });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    return errorResponse(err, "Failed to record entry");
  }
}
