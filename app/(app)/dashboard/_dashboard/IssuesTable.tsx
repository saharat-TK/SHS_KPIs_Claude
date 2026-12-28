"use client";

import { Fragment, useMemo, useState } from "react";
import { Badge, Button, EmptyState, Icon, Table, Td, Th, Tr } from "@/components/ui";
import type { IssueRow } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";

const KPI_NAME_ORDER = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function IssuesTable({
  rows,
  onOpenKpi,
}: {
  rows: IssueRow[];
  onOpenKpi: (kpiId: number) => void;
}) {
  const t = useT();
  const groupedRows = useMemo(
    () =>
      Array.from(
        rows.reduce((groups, row) => {
          const group = groups.get(row.kpiId) ?? [];
          group.push(row);
          groups.set(row.kpiId, group);
          return groups;
        }, new Map<number, IssueRow[]>()),
        ([kpiId, issues]) => ({
          kpiId,
          name: issues[0].kpiName,
          issues: [...issues].sort((a, b) => b.quarterNo - a.quarterNo),
        }),
      ).sort((a, b) => KPI_NAME_ORDER.compare(a.name, b.name)),
    [rows],
  );

  // Default first 2 groups expanded when the list is small so issues are
  // immediately readable without needing extra clicks.
  const [expandedKpiIds, setExpandedKpiIds] = useState<Set<number>>(
    () => new Set(groupedRows.length <= 3 ? groupedRows.map((g) => g.kpiId) : []),
  );

  const toggleGroup = (kpiId: number) => {
    setExpandedKpiIds((current) => {
      const next = new Set(current);
      if (next.has(kpiId)) next.delete(kpiId);
      else next.add(kpiId);
      return next;
    });
  };

  const allExpanded = groupedRows.length > 0 && groupedRows.every((g) => expandedKpiIds.has(g.kpiId));

  if (rows.length === 0) {
    return (
      <EmptyState
        icon="task_alt"
        title={t("dashboard.issues.emptyTitle")}
        message={t("dashboard.issues.emptyMessage")}
      />
    );
  }

  return (
    <div>
      {groupedRows.length > 1 && (
        <div className="flex justify-end border-b border-black/[0.06] px-lg py-xs">
          <Button
            variant="ghost"
            size="sm"
            icon={allExpanded ? "unfold_less" : "unfold_more"}
            onClick={() =>
              setExpandedKpiIds(
                allExpanded ? new Set() : new Set(groupedRows.map((g) => g.kpiId)),
              )
            }
          >
            {allExpanded
              ? t("dashboard.issues.collapseAll")
              : t("dashboard.issues.expandAll")}
          </Button>
        </div>
      )}
      <Table className="min-w-[600px] table-fixed">
        <thead>
          <tr>
            <Th align="center" className="w-20 whitespace-nowrap">
              {t("dashboard.issues.colQuarter")}
            </Th>
            <Th>{t("dashboard.issues.colIssue")}</Th>
            <Th>{t("dashboard.issues.colRemedy")}</Th>
          </tr>
        </thead>
        <tbody>
          {groupedRows.map((group) => {
            const expanded = expandedKpiIds.has(group.kpiId);
            const latest = group.issues[0];
            return (
              <Fragment key={group.kpiId}>
                <tr>
                  <td colSpan={3} className="border-b border-hairline bg-surface-soft p-0">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.kpiId)}
                      aria-expanded={expanded}
                      className="flex w-full items-center gap-sm px-lg py-sm text-left transition-colors hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    >
                      <Icon
                        name={expanded ? "expand_less" : "expand_more"}
                        size={18}
                        className="shrink-0 text-mute"
                      />
                      <span className="font-medium text-on-surface">{group.name}</span>
                      <span className="shrink-0 text-caption-sm text-mute">
                        {t("dashboard.issues.issueCount", { count: group.issues.length })}
                      </span>
                      {!expanded && latest && (
                        <span className="ml-auto hidden max-w-[40%] truncate text-caption-sm text-mute md:inline">
                          Q{latest.quarterNo}: {latest.issue}
                        </span>
                      )}
                    </button>
                  </td>
                </tr>
                {expanded &&
                  group.issues.map((r) => (
                    <Tr key={`${r.kpiId}-${r.quarterNo}`} onClick={() => onOpenKpi(r.kpiId)}>
                      <Td align="center" className="w-20 align-top whitespace-nowrap">
                        <Badge tone="neutral">Q{r.quarterNo}</Badge>
                      </Td>
                      <Td className="align-top">
                        <span className="line-clamp-3" title={r.issue}>
                          {r.issue}
                        </span>
                      </Td>
                      <Td className="align-top">
                        {r.solution == null ? (
                          <span className="text-mute">—</span>
                        ) : (
                          <span className="line-clamp-3" title={r.solution}>
                            {r.solution}
                          </span>
                        )}
                      </Td>
                    </Tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}
