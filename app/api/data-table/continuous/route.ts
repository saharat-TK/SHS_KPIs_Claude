import { NextResponse } from "next/server";
import { pool } from "@/lib/db/mysql";
import type { RowDataPacket } from "mysql2";
import {
  KPI_QUARTER_PROGRESS_FIELDS,
  METRIC_QUARTER_PROGRESS_FIELDS,
  PERF_KPI_FIELDS,
  PERF_METRIC_FIELDS,
} from "@/lib/kpi/fields";
import { actorSeesHiddenRecords } from "@/lib/kpi/performanceRecordSql";
import { requireActor, actorErrorResponse } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const toNum = (v: unknown): number | null => (v == null ? null : Number(v));

export async function GET() {
  try {
    const actor = await requireActor();
    const hiddenFilter = actorSeesHiddenRecords(actor) ? "" : "AND r.is_hidden = 0";

    const [recordRows] = await pool.query<RowDataPacket[]>(
      `SELECT r.id, r.source_set_id AS sourceSetId, r.name,
              r.start_year AS startYear, r.end_year AS endYear,
              r.status, r.is_hidden AS isHidden
         FROM performance_record r
        WHERE r.status IN ('active', 'completed')
          ${hiddenFilter}
        ORDER BY r.start_year ASC, r.id ASC`,
    );

    if (recordRows.length === 0) {
      return NextResponse.json({ records: [], kpis: [], metrics: [], categories: [] });
    }

    const records = recordRows.map((r) => ({
      id: Number(r.id),
      sourceSetId: Number(r.sourceSetId),
      name: String(r.name),
      startYear: Number(r.startYear),
      endYear: Number(r.endYear),
      status: r.status,
      isHidden: Boolean(r.isHidden),
    }));
    const recordIds = records.map((r) => r.id);
    const sourceSetIds = [...new Set(records.map((r) => r.sourceSetId))];

    const [[kpiRows], [metricRows], [categoryRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        `SELECT ${PERF_KPI_FIELDS}
           FROM perf_kpi k
          WHERE k.record_id IN (?)
          ORDER BY k.record_id, k.sort_order, k.id`,
        [recordIds],
      ),
      pool.query<RowDataPacket[]>(
        `SELECT ${PERF_METRIC_FIELDS}, k.record_id AS recordId
           FROM perf_metric m
           JOIN perf_kpi k ON k.id = m.perf_kpi_id
          WHERE k.record_id IN (?)
          ORDER BY m.perf_kpi_id, m.sort_order, m.id`,
        [recordIds],
      ),
      pool.query<RowDataPacket[]>(
        `SELECT id, set_id AS setId, kpi_type AS kpiType, name AS label, sort_order AS sortOrder
           FROM kpi_categories
          WHERE set_id IN (?)
          ORDER BY sort_order, id`,
        [sourceSetIds],
      ),
    ]);

    const kpiIds = kpiRows.map((k) => Number(k.id));
    const metricIds = metricRows.map((m) => Number(m.id));

    const [
      [kpiTargets],
      [kpiProgress],
      [metricTargets],
      [metricProgress],
    ] = await Promise.all([
      kpiIds.length > 0
        ? pool.query<RowDataPacket[]>(
            `SELECT perf_kpi_id AS perfKpiId, year_no AS yearNo, target_value AS targetValue
               FROM perf_kpi_annual_target
              WHERE perf_kpi_id IN (?)
              ORDER BY year_no`,
            [kpiIds],
          )
        : Promise.resolve([[] as RowDataPacket[]]),
      kpiIds.length > 0
        ? pool.query<RowDataPacket[]>(
            `SELECT perf_kpi_id AS perfKpiId, ${KPI_QUARTER_PROGRESS_FIELDS}
               FROM perf_kpi_quarter_progress
              WHERE perf_kpi_id IN (?)
              ORDER BY year_no, quarter_no`,
            [kpiIds],
          )
        : Promise.resolve([[] as RowDataPacket[]]),
      metricIds.length > 0
        ? pool.query<RowDataPacket[]>(
            `SELECT perf_metric_id AS perfMetricId, year_no AS yearNo, target_value AS targetValue
               FROM perf_metric_annual_target
              WHERE perf_metric_id IN (?)
              ORDER BY year_no`,
            [metricIds],
          )
        : Promise.resolve([[] as RowDataPacket[]]),
      metricIds.length > 0
        ? pool.query<RowDataPacket[]>(
            `SELECT perf_metric_id AS perfMetricId, ${METRIC_QUARTER_PROGRESS_FIELDS}
               FROM perf_metric_quarter_progress
              WHERE perf_metric_id IN (?)
              ORDER BY year_no, quarter_no`,
            [metricIds],
          )
        : Promise.resolve([[] as RowDataPacket[]]),
    ]);

    const kpiTargetsById = new Map<number, { yearNo: number; targetValue: number | null }[]>();
    for (const t of kpiTargets) {
      const id = Number(t.perfKpiId);
      const list = kpiTargetsById.get(id) ?? [];
      list.push({ yearNo: Number(t.yearNo), targetValue: toNum(t.targetValue) });
      kpiTargetsById.set(id, list);
    }

    const kpiProgressById = new Map<
      number,
      {
        yearNo: number;
        quarterNo: number;
        progressValue: number | null;
        variable1Value: number | null;
        variable2Value: number | null;
        isComputed: boolean;
        valueSource: string;
        issue: string | null;
        solution: string | null;
      }[]
    >();
    for (const p of kpiProgress) {
      const id = Number(p.perfKpiId);
      const list = kpiProgressById.get(id) ?? [];
      list.push({
        yearNo: Number(p.yearNo),
        quarterNo: Number(p.quarterNo),
        progressValue: toNum(p.progressValue),
        variable1Value: toNum(p.variable1Value),
        variable2Value: toNum(p.variable2Value),
        isComputed: Boolean(p.isComputed),
        valueSource: p.valueSource,
        issue: p.issue ?? null,
        solution: p.solution ?? null,
      });
      kpiProgressById.set(id, list);
    }

    const metricTargetsById = new Map<number, { yearNo: number; targetValue: number | null }[]>();
    for (const t of metricTargets) {
      const id = Number(t.perfMetricId);
      const list = metricTargetsById.get(id) ?? [];
      list.push({ yearNo: Number(t.yearNo), targetValue: toNum(t.targetValue) });
      metricTargetsById.set(id, list);
    }

    const metricProgressById = new Map<
      number,
      {
        yearNo: number;
        quarterNo: number;
        progressValue: number | null;
        variable1Value: number | null;
        variable2Value: number | null;
        isComputed: boolean;
        issue: string | null;
        solution: string | null;
      }[]
    >();
    for (const p of metricProgress) {
      const id = Number(p.perfMetricId);
      const list = metricProgressById.get(id) ?? [];
      list.push({
        yearNo: Number(p.yearNo),
        quarterNo: Number(p.quarterNo),
        progressValue: toNum(p.progressValue),
        variable1Value: toNum(p.variable1Value),
        variable2Value: toNum(p.variable2Value),
        isComputed: Boolean(p.isComputed),
        issue: p.issue ?? null,
        solution: p.solution ?? null,
      });
      metricProgressById.set(id, list);
    }

    const kpis = kpiRows.map((k) => {
      const id = Number(k.id);
      return {
        ...k,
        id,
        recordId: Number(k.recordId),
        sourceKpiId: toNum(k.sourceKpiId),
        weight: Number(k.weight ?? 0),
        fiveYearTarget: toNum(k.fiveYearTarget),
        thresholdGreen: toNum(k.thresholdGreen),
        thresholdAmber: toNum(k.thresholdAmber),
        rankingNumber: toNum(k.rankingNumber),
        hasChildren: Boolean(k.hasChildren),
        annualTargets: kpiTargetsById.get(id) ?? [],
        progress: kpiProgressById.get(id) ?? [],
      };
    });

    const metrics = metricRows.map((m) => {
      const id = Number(m.id);
      return {
        ...m,
        id,
        perfKpiId: Number(m.perfKpiId),
        recordId: Number(m.recordId),
        sourceMetricId: toNum(m.sourceMetricId),
        weight: Number(m.weight ?? 0),
        fiveYearTarget: toNum(m.fiveYearTarget),
        thresholdGreen: toNum(m.thresholdGreen),
        thresholdAmber: toNum(m.thresholdAmber),
        annualTargets: metricTargetsById.get(id) ?? [],
        progress: metricProgressById.get(id) ?? [],
      };
    });

    const categories = categoryRows.map((c) => ({
      id: String(c.id),
      setId: Number(c.setId),
      kpiType: String(c.kpiType),
      label: String(c.label),
      sortOrder: Number(c.sortOrder),
    }));

    return NextResponse.json({ records, kpis, metrics, categories });
  } catch (err) {
    const authError = actorErrorResponse(err);
    if (authError) return authError;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load continuous data table" },
      { status: 500 },
    );
  }
}
