"use client";

import { Badge, Select, Tabs } from "@/components/ui";
import { kpisInGroup } from "@/lib/kpi/dashboard";
import type { PerformanceStatus } from "@/lib/types";
import { useT } from "@/lib/i18n/useT";
import type { DashboardScope } from "./useDashboardScope";

const STATUS_TONE: Record<PerformanceStatus, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  completed: "warning",
};

/** The record's status badge, plus a switcher when more than one record is
 *  active. Shared by the Dashboard and Data Table page headers. */
export function RecordPicker({ scope }: { scope: DashboardScope }) {
  const t = useT();
  const { record, activeRecords, setFilters } = scope;
  const statusLabel = (s: PerformanceStatus) => t(`dashboard.filters.recordStatus.${s}`);

  return (
    <>
      {record && <Badge tone={STATUS_TONE[record.status]}>{statusLabel(record.status)}</Badge>}
      {/* Only admins ever receive hidden records from the API. */}
      {record?.isHidden && <Badge tone="neutral">{t("dashboard.filters.hiddenBadge")}</Badge>}
      {activeRecords.length > 1 && (
        <Select
          aria-label={t("dashboard.filters.recordPickerAria")}
          value={String(record?.id ?? "")}
          onChange={(e) => setFilters({ recordId: Number(e.target.value) })}
          className="h-[36px] w-auto min-w-[200px] max-w-[320px] rounded-lg"
        >
          {activeRecords.map((r) => (
            <option key={r.id} value={r.id}>
              {r.isHidden ? `${r.name} (${t("dashboard.filters.hiddenBadge")})` : r.name}
            </option>
          ))}
        </Select>
      )}
    </>
  );
}

/** "All Groups" plus one tab per group in use, each with its KPI count. */
export function GroupTabs({ scope }: { scope: DashboardScope }) {
  const t = useT();
  const { typed, groups, categories, activeGroup, setFilters } = scope;
  return (
    <Tabs
      items={[
        { id: "all", label: t("dashboard.filters.allGroups"), count: typed.length },
        ...groups.map((g) => ({
          id: g.id,
          label: g.label,
          count: kpisInGroup(typed, g.id, categories).length,
        })),
      ]}
      active={activeGroup}
      onChange={(g) => setFilters({ group: g })}
      className="rounded-xl border border-black/[0.07] !border-b-black/[0.07] bg-surface-lowest px-sm shadow-card"
    />
  );
}
