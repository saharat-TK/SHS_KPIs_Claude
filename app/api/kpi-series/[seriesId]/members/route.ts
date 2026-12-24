import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import { isValidSeriesId } from "@/lib/kpi/series";
import { requireActor, actorErrorResponse } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { seriesId: string } },
) {
  try {
    await requireActor();
    const seriesId = decodeURIComponent(params.seriesId ?? "").trim();
    if (!isValidSeriesId(seriesId)) {
      return NextResponse.json({ error: "Invalid seriesId format" }, { status: 400 });
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT k.id AS kpiId, k.set_id AS setId, s.name AS setName,
              s.start_year AS startYear, s.end_year AS endYear, s.status AS setStatus,
              k.ranking_code AS rankingCode, k.name, k.kpi_type AS kpiType,
              k.unit, k.is_draft AS isDraft
         FROM library_kpi k
         JOIN strategic_set s ON s.id = k.set_id
        WHERE k.series_id = ?
        ORDER BY s.start_year ASC, s.id ASC, k.id ASC`,
      [seriesId.toLowerCase()],
    );
    return NextResponse.json(
      rows.map((r) => ({
        kpiId: Number(r.kpiId),
        setId: Number(r.setId),
        setName: String(r.setName),
        startYear: Number(r.startYear),
        endYear: Number(r.endYear),
        setStatus: r.setStatus,
        rankingCode: r.rankingCode ?? null,
        name: String(r.name),
        kpiType: r.kpiType,
        unit: r.unit ?? null,
        isDraft: Boolean(r.isDraft),
      })),
    );
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load KPI series members" },
      { status: 500 },
    );
  }
}
