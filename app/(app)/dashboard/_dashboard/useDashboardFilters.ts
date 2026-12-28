"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PERFORMANCE_YEAR_COUNT } from "@/lib/kpi/performancePeriods";
import type { DashboardGroupBy } from "@/lib/kpi/dashboard";

export type DashboardView = "scorecards" | "table";

export interface DashboardFilters {
  /** Null means "follow whatever record is active" — the URL pins one only
   *  after an explicit switch, so a bare link keeps tracking the live record. */
  recordId: number | null;
  /** True when the URL explicitly asks for `?record=all` (Data Table continuous view). */
  isAllRecords: boolean;
  year: number;
  quarter: number;
  /** True when `?y=` is explicitly present in the URL. */
  hasExplicitYear: boolean;
  /** True when `?q=` is explicitly present in the URL. */
  hasExplicitQuarter: boolean;
  /** "all", a category id, or UNCATEGORISED. */
  group: string;
  /** A kpi_type slug. Not validated here — kpi_type is a DB table, so the live
   *  list decides what is real. Dashboard falls back when it isn't. */
  type: string;
  /** What the group tabs and scorecards split by. */
  groupBy: DashboardGroupBy;
  /** Whether "All Groups" renders Scorecards or Table. */
  view: DashboardView;
}

/** Defaults applied when the key is absent. A key whose value equals its default
 *  is dropped from the URL, so the common view has a clean address. */
const DEFAULT_YEAR = 1;
const DEFAULT_QUARTER = 4;
const DEFAULT_GROUP = "all";
export const DEFAULT_KPI_TYPE = "strategic";
const DEFAULT_GROUP_BY: DashboardGroupBy = "category";
const DEFAULT_VIEW: DashboardView = "scorecards";

/** Parse to an integer inside [min, max], or fall back. A hand-edited ?q=9 must
 *  degrade to a usable view, never blank the page. */
function clampParam(raw: string | null, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

/**
 * Dashboard filter state, held in the URL so a view can be linked and pasted.
 * Keys are kept short (`record`, `y`, `q`, `g`, `gb`) because these addresses get
 * shared in chat.
 *
 * Writes use router.replace, not push: stepping the quarter should not fill the
 * back stack, so Back still means "the page before the dashboard".
 */
export function useDashboardFilters(): DashboardFilters & {
  setFilters: (patch: Partial<DashboardFilters> & { allRecords?: boolean }) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = useMemo<DashboardFilters>(() => {
    const rawParam = searchParams.get("record");
    const isAllRecords = rawParam === "all";
    const rawRecord = Number(rawParam);
    const rawYear = searchParams.get("y");
    const rawQuarter = searchParams.get("q");
    return {
      recordId:
        !isAllRecords && Number.isInteger(rawRecord) && rawRecord > 0 ? rawRecord : null,
      isAllRecords,
      year: clampParam(rawYear, 1, PERFORMANCE_YEAR_COUNT, DEFAULT_YEAR),
      quarter: clampParam(rawQuarter, 1, 4, DEFAULT_QUARTER),
      hasExplicitYear: rawYear != null,
      hasExplicitQuarter: rawQuarter != null,
      group: searchParams.get("g") || DEFAULT_GROUP,
      type: searchParams.get("t") || DEFAULT_KPI_TYPE,
      groupBy: searchParams.get("gb") === "edpex" ? "edpex" : DEFAULT_GROUP_BY,
      view: searchParams.get("v") === "table" ? "table" : DEFAULT_VIEW,
    };
  }, [searchParams]);

  const setFilters = useCallback(
    (patch: Partial<DashboardFilters> & { allRecords?: boolean }) => {
      const next = new URLSearchParams(searchParams.toString());
      const put = (key: string, value: string, fallback: string) => {
        if (value === fallback) next.delete(key);
        else next.set(key, value);
      };
      if (patch.allRecords === true) {
        next.set("record", "all");
      } else if ("recordId" in patch) {
        if (patch.recordId == null) next.delete("record");
        else next.set("record", String(patch.recordId));
      }
      // Keep explicit year/quarter in the URL so a user pick never snaps back
      // to the smart default period computed from open periods / latest data.
      if (patch.year != null) next.set("y", String(patch.year));
      if (patch.quarter != null) next.set("q", String(patch.quarter));
      if (patch.group != null) put("g", patch.group, DEFAULT_GROUP);
      if (patch.type != null) put("t", patch.type, DEFAULT_KPI_TYPE);
      if (patch.groupBy != null) put("gb", patch.groupBy, DEFAULT_GROUP_BY);
      if (patch.view != null) put("v", patch.view, DEFAULT_VIEW);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  return { ...filters, setFilters };
}
