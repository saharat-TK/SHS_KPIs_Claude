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
  parseJsonColumn,
  loadRefChecker,
  resolveColumnOptions,
} from "@/lib/kpi/dataSourcesServer";
import { requireActor } from "@/lib/auth/session";
import {
  isEntryComplete,
  normalizeEntryPeriod,
  validateEntryValues,
} from "@/lib/kpi/dataSources";
import type { DataSourceEntry } from "@/lib/types";
import { feedFromDataSource } from "@/lib/kpi/dataSourceFeed";

export const dynamic = "force-dynamic";

/** The owning source of an entry, or null when the entry doesn't exist. */
async function sourceIdForEntry(entryId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT data_source_id AS dataSourceId FROM data_source_entry WHERE id = ?",
    [entryId],
  );
  return rows[0] ? Number(rows[0].dataSourceId) : null;
}

async function sourceForEntry(entryId: string) {
  const sourceId = await sourceIdForEntry(entryId);
  return sourceId === null ? null : loadSourceShape(pool, sourceId);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requireActor();
    const b = await req.json();

    const sourceId = await sourceIdForEntry(params.id);
    if (sourceId === null) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockDataSource(conn, sourceId);
      const source = await loadSourceShape(conn, sourceId);
      const [current] = await conn.query<RowDataPacket[]>(
        "SELECT values_json AS valuesJson FROM data_source_entry WHERE id = ? AND data_source_id = ?",
        [params.id, sourceId],
      );
      if (!source || !current[0]) {
        await conn.rollback();
        return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      }
      const denied = await checkEntryWriteAccess(conn, source, actor.facultyId, actor.role);
      if (denied) {
        await conn.rollback();
        return NextResponse.json({ error: denied }, { status: 403 });
      }

      const setClauses: string[] = [];
      const values: unknown[] = [];
      let cells = parseJsonColumn<DataSourceEntry["values"]>(current[0].valuesJson, {});
      if ("year" in b || "quarter" in b) {
        const period = normalizeEntryPeriod(source.periodGrain, b.year, b.quarter);
        setClauses.push("year = ?", "quarter = ?");
        values.push(period.year, period.quarter);
      }
      if ("values" in b) {
        const columns = await resolveColumnOptions(conn, source.columns);
        // Opt-in for a row that is being saved with required inputs missing.
        cells = validateEntryValues(columns, b.values ?? {}, {
          allowIncomplete: b.allowIncomplete === true,
        });
        (await loadRefChecker(conn, source.columns))(cells);
        setClauses.push("values_json = ?", "is_incomplete = ?");
        values.push(JSON.stringify(cells), isEntryComplete(columns, cells) ? 0 : 1);
      }
      if ("note" in b) {
        setClauses.push("note = ?");
        values.push(b.note?.trim() || null);
      }
      if (setClauses.length === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "No fields to update" }, { status: 400 });
      }

      const calculate = createEntryCalculationWriter(source.columns);
      setClauses.push("calculated_values = ?");
      await conn.query<ResultSetHeader>(
        `UPDATE data_source_entry SET ${setClauses.join(", ")} WHERE id = ? AND data_source_id = ?`,
        [...values, calculate(cells), params.id, sourceId],
      );
      await feedFromDataSource(conn, sourceId);
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT ${ENTRY_SELECT} ${ENTRY_FROM} WHERE e.id = ?`,
        [params.id],
      );
      await conn.commit();
      return NextResponse.json(createEntryRowMapper(source.columns)(rows[0]));
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    return errorResponse(err, "Failed to update entry");
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const actor = await requireActor();

    const source = await sourceForEntry(params.id);
    if (!source) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    const denied = await checkEntryWriteAccess(
      pool,
      source,
      actor.facultyId,
      actor.role,
    );
    if (denied) return NextResponse.json({ error: denied }, { status: 403 });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockDataSource(conn, source.id);
      const [result] = await conn.query<ResultSetHeader>(
        "DELETE FROM data_source_entry WHERE id = ?",
        [params.id],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      }
      // Removing a row changes what the KPIs it fed should say.
      await feedFromDataSource(conn, source.id);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return NextResponse.json({ id: Number(params.id) });
  } catch (err) {
    return errorResponse(err, "Failed to delete entry");
  }
}
