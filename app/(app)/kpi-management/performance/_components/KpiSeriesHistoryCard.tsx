"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Badge, Card, CardBody, CardHeader, SegmentedControl } from "@/components/ui";
import { useKpiSeriesHistory } from "@/lib/data/hooks";
import { formatNumber, cn } from "@/lib/utils";

const INK = "#1a1c1c";
const MUTE = "#757575";
const GRID = "#cccccc";
const PRIMARY = "#416900";
const PRIMARY_BRIGHT = "#76b900";
const LINK_BLUE = "#0046a4";

const AXIS = { fontSize: 12, fill: MUTE };
const TOOLTIP = {
  contentStyle: {
    fontSize: 13,
    borderRadius: 2,
    border: `1px solid ${GRID}`,
    boxShadow: "0 0 5px 0 rgba(0,0,0,0.1)",
    color: INK,
  },
  labelStyle: { color: INK, fontWeight: 700 },
} as const;

type ChartMode = "percent" | "raw";

/**
 * Multi-year KPI results stitched across `active` and `completed` performance
 * records sharing the same `series_id`. Renders nothing when the KPI exists in
 * only one eligible record so single-set views stay uncluttered.
 */
export function KpiSeriesHistoryCard({
  seriesId,
  currentRecordId,
  compact = false,
}: {
  seriesId?: string;
  currentRecordId?: number;
  compact?: boolean;
}) {
  const historyQ = useKpiSeriesHistory(seriesId);
  const data = historyQ.data;
  const [mode, setMode] = useState<ChartMode>("raw");

  useEffect(() => {
    if (data?.hasUnitChange) setMode("percent");
  }, [data?.hasUnitChange]);

  const effectiveMode: ChartMode = data?.hasUnitChange ? "percent" : mode;

  const yearCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of data?.points ?? []) {
      counts.set(p.calendarYear, (counts.get(p.calendarYear) ?? 0) + 1);
    }
    return counts;
  }, [data?.points]);

  const plottedPoints = useMemo(() => {
    const pts = data?.points ?? [];
    const withData = pts.filter(
      (p) => p.annualTarget != null || p.latestValue != null,
    );
    const chosen = withData.length > 0 ? withData : pts;
    return chosen.map((p) => {
      const overlapped = (yearCounts.get(p.calendarYear) ?? 0) > 1;
      return {
        ...p,
        axisLabel: overlapped
          ? `${p.calendarYear} (${p.rankingCode ?? `R${p.recordId}`})`
          : String(p.calendarYear),
        percentRounded:
          p.percentOfTarget == null ? null : Math.round(p.percentOfTarget * 10) / 10,
      };
    });
  }, [data?.points, yearCounts]);

  const hasChartData = plottedPoints.some(
    (p) => p.annualTarget != null || p.latestValue != null,
  );

  if (historyQ.isLoading || !data || data.segments.length <= 1) {
    return null;
  }

  return (
    <Card elevated={!compact}>
      <CardHeader
        title="History across Strategic Sets"
        subtitle={`${data.segments.length} records (active & completed)`}
        actions={
          !data.hasUnitChange ? (
            <SegmentedControl
              items={[
                { id: "raw", label: "Actual vs Target" },
                { id: "percent", label: "% of Target" },
              ]}
              active={effectiveMode}
              onChange={(id) => setMode(id as ChartMode)}
              ariaLabel="History chart mode"
              className="h-[26px]"
            />
          ) : undefined
        }
      />
      <CardBody className="flex flex-col gap-md">
        {(data.hasUnitChange || data.hasYearOverlap) && (
          <div className="flex flex-wrap gap-sm text-caption-sm text-warning">
            {data.hasUnitChange && (
              <span>Units changed across sets — comparing % of target.</span>
            )}
            {data.hasYearOverlap && (
              <span>Overlapping years are shown separately per performance record.</span>
            )}
          </div>
        )}

        {hasChartData ? (
          <div style={{ width: "100%", height: compact ? 190 : 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={plottedPoints}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="axisLabel" tick={AXIS} />
                <YAxis
                  tick={AXIS}
                  tickFormatter={(v) =>
                    effectiveMode === "percent" ? `${v}%` : formatNumber(Number(v), 0)
                  }
                />
                <Tooltip
                  {...TOOLTIP}
                  formatter={(value: unknown, name: unknown) => {
                    if (value == null) return ["—", String(name)];
                    const num = Number(value);
                    return [
                      effectiveMode === "percent"
                        ? `${formatNumber(num, 1)}%`
                        : formatNumber(num, 2),
                      String(name),
                    ];
                  }}
                />
                {effectiveMode === "percent" ? (
                  <>
                    <ReferenceLine y={100} stroke={PRIMARY} strokeDasharray="4 4" />
                    <Bar
                      dataKey="percentRounded"
                      name="% of Target"
                      fill={PRIMARY_BRIGHT}
                      radius={[3, 3, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                  </>
                ) : (
                  <>
                    <Bar
                      dataKey="latestValue"
                      name="Actual"
                      fill={PRIMARY_BRIGHT}
                      radius={[3, 3, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="annualTarget"
                      name="Target"
                      stroke={LINK_BLUE}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-caption-sm text-mute">
            No targets or progress recorded across these sets yet.
          </p>
        )}

        <div className="overflow-x-auto rounded border border-hairline">
          <table className="w-full text-left text-caption-sm">
            <thead className="border-b border-hairline bg-surface-soft text-mute">
              <tr>
                <th className="px-sm py-xs font-medium whitespace-nowrap">Year (B.E.)</th>
                <th className="px-sm py-xs font-medium">Record</th>
                <th className="px-sm py-xs font-medium whitespace-nowrap">No.</th>
                <th className="px-sm py-xs text-right font-medium whitespace-nowrap">Target</th>
                <th className="px-sm py-xs text-right font-medium whitespace-nowrap">Actual</th>
                <th className="px-sm py-xs text-right font-medium whitespace-nowrap">% Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {plottedPoints.map((p) => {
                const isCurrent = currentRecordId != null && p.recordId === currentRecordId;
                return (
                  <tr
                    key={`${p.recordId}:${p.yearNo}`}
                    className={cn(isCurrent && "bg-primary-container/5")}
                  >
                    <td className="px-sm py-xs font-mono whitespace-nowrap">
                      {p.calendarYear}
                    </td>
                    <td className="px-sm py-xs">
                      <Link
                        href={`/kpi-management/performance/${p.recordId}/kpis/${p.perfKpiId}`}
                        className="text-link hover:underline"
                      >
                        {p.recordName}
                      </Link>
                    </td>
                    <td className="px-sm py-xs font-sans font-medium tabular-nums whitespace-nowrap text-mute">
                      {p.rankingCode ?? "—"}
                    </td>
                    <td className="px-sm py-xs text-right whitespace-nowrap">
                      {p.annualTarget == null
                        ? "—"
                        : `${formatNumber(p.annualTarget, 2)}${data.hasUnitChange && p.unit ? ` ${p.unit}` : ""}`}
                    </td>
                    <td className="px-sm py-xs text-right whitespace-nowrap">
                      {p.latestValue == null ? (
                        "—"
                      ) : (
                        <span className="inline-flex items-center justify-end gap-xs">
                          <span>
                            {formatNumber(p.latestValue, 2)}
                            {data.hasUnitChange && p.unit ? ` ${p.unit}` : ""}
                          </span>
                          {p.latestQuarter != null && (
                            <Badge tone="neutral">Q{p.latestQuarter}</Badge>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-sm py-xs text-right font-medium whitespace-nowrap">
                      {p.percentOfTarget == null
                        ? "—"
                        : `${formatNumber(p.percentOfTarget, 0)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
