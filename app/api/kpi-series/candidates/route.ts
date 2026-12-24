import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import { requireActor, actorErrorResponse } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireActor();
    const excludeSetId = Number(req.nextUrl.searchParams.get("excludeSetId"));
    if (!Number.isInteger(excludeSetId) || excludeSetId <= 0) {
      return NextResponse.json({ error: "excludeSetId is required" }, { status: 400 });
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT k.id AS kpiId, k.series_id AS seriesId, k.set_id AS setId,
              s.name AS setName, s.start_year AS startYear, s.end_year AS endYear,
              k.ranking_code AS rankingCode, k.name, k.kpi_type AS kpiType, k.unit
         FROM library_kpi k
         JOIN strategic_set s ON s.id = k.set_id
        WHERE k.set_id <> ?
          AND k.series_id NOT IN (SELECT series_id FROM library_kpi WHERE set_id = ?)
        ORDER BY s.start_year DESC, k.ranking_code ASC, k.name ASC`,
      [excludeSetId, excludeSetId],
    );
    return NextResponse.json(
      rows.map((r) => ({
        kpiId: Number(r.kpiId),
        seriesId: String(r.seriesId),
        setId: Number(r.setId),
        setName: String(r.setName),
        startYear: Number(r.startYear),
        endYear: Number(r.endYear),
        rankingCode: r.rankingCode ?? null,
        name: String(r.name),
        kpiType: r.kpiType,
        unit: r.unit ?? null,
      })),
    );
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load KPI series candidates" },
      { status: 500 },
    );
  }
}
