import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import { buildSeriesTimeline, isValidSeriesId } from "@/lib/kpi/series";
import { actorSeesHiddenRecords } from "@/lib/kpi/performanceRecordSql";
import { requireActor, actorErrorResponse } from "@/lib/auth/session";
import type { KpiSeriesHistorySegment } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { seriesId: string } },
) {
  try {
    const actor = await requireActor();
    const seriesId = decodeURIComponent(params.seriesId ?? "").trim();
    if (!isValidSeriesId(seriesId)) {
      return NextResponse.json({ error: "Invalid seriesId format" }, { status: 400 });
    }
    const normalizedSeriesId = seriesId.toLowerCase();
    const hiddenFilter = actorSeesHiddenRecords(actor) ? "" : "AND r.is_hidden = 0";

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT k.id AS perfKpiId, k.record_id AS recordId, k.name AS kpiName,
              k.ranking_code AS rankingCode, k.unit,
              r.name AS recordName, r.status, r.start_year AS startYear, r.end_year AS endYear
         FROM perf_kpi k
         JOIN performance_record r ON r.id = k.record_id
        WHERE k.series_id = ?
          AND r.status IN ('active', 'completed')
          ${hiddenFilter}
        ORDER BY r.start_year ASC, r.id ASC, k.id ASC`,
      [normalizedSeriesId],
    );

    if (rows.length === 0) {
      return NextResponse.json({
        seriesId: normalizedSeriesId,
        segments: [],
        points: [],
        hasUnitChange: false,
        hasYearOverlap: false,
      });
    }

    const perfKpiIds = rows.map((r) => Number(r.perfKpiId));

    const [[targetRows], [progressRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        `SELECT perf_kpi_id AS perfKpiId, year_no AS yearNo, target_value AS targetValue
           FROM perf_kpi_annual_target
          WHERE perf_kpi_id IN (?)`,
        [perfKpiIds],
      ),
      pool.query<RowDataPacket[]>(
        `SELECT perf_kpi_id AS perfKpiId, year_no AS yearNo, quarter_no AS quarterNo,
                progress_value AS progressValue
           FROM perf_kpi_quarter_progress
          WHERE perf_kpi_id IN (?)`,
        [perfKpiIds],
      ),
    ]);

    const targetsByKey = new Map<string, number | null>();
    for (const t of targetRows) {
      targetsByKey.set(
        `${Number(t.perfKpiId)}:${Number(t.yearNo)}`,
        t.targetValue == null ? null : Number(t.targetValue),
      );
    }

    const quartersByKey = new Map<
      string,
      { quarterNo: number; progressValue: number | null }[]
    >();
    for (const p of progressRows) {
      const key = `${Number(p.perfKpiId)}:${Number(p.yearNo)}`;
      const list = quartersByKey.get(key) ?? [];
      list.push({
        quarterNo: Number(p.quarterNo),
        progressValue: p.progressValue == null ? null : Number(p.progressValue),
      });
      quartersByKey.set(key, list);
    }

    const segments: KpiSeriesHistorySegment[] = rows.map((r) => {
      const perfKpiId = Number(r.perfKpiId);
      return {
        recordId: Number(r.recordId),
        recordName: String(r.recordName),
        status: r.status,
        startYear: Number(r.startYear),
        endYear: Number(r.endYear),
        perfKpiId,
        kpiName: String(r.kpiName),
        rankingCode: r.rankingCode ?? null,
        unit: r.unit ?? null,
        years: [1, 2, 3, 4, 5].map((yearNo) => ({
          yearNo,
          annualTarget: targetsByKey.get(`${perfKpiId}:${yearNo}`) ?? null,
          quarters: quartersByKey.get(`${perfKpiId}:${yearNo}`) ?? [],
        })),
      };
    });

    const timeline = buildSeriesTimeline(segments);
    return NextResponse.json({ seriesId: normalizedSeriesId, ...timeline });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load KPI series history" },
      { status: 500 },
    );
  }
}
