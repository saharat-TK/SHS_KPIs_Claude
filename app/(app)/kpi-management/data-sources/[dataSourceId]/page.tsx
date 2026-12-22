"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Card,
  Table,
  Th,
  Td,
  Button,
  Badge,
  Tabs,
  QueryBoundary,
  EmptyState,
  SearchInput,
  useConfirm,
} from "@/components/ui";
import { RequirePermission } from "@/components/shell/Guard";
import { useBreadcrumbLabel } from "@/components/shell/BreadcrumbLabels";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  useCommitteeMemberships,
  useCommittees,
  useDataSource,
  useDataSourceColumns,
  useDataSourceEntries,
  useDataSourceLinks,
  useDeleteDataSourceLink,
  useUpdateDataSource,
  useFacultyRecords,
  useAcademicCatalog,
} from "@/lib/data/hooks";
import {
  buildColumnChoices,
  canDeleteDataSource,
  foreignFeedCount,
  secretaryCommitteeIds,
  sourceManagerAccess,
  formatCellValue,
  formatEntryPeriod,
} from "@/lib/kpi/dataSources";
import { describeMapping } from "@/lib/kpi/dataSourceFilters";
import { buildCellLabels } from "@/lib/kpi/academicCatalog";
import { downloadCsv, toCsv } from "@/lib/csv";
import { Icon } from "@/components/ui/Icon";
import type { DataSourceColumn, DataSourceEntry, DataSourceLink } from "@/lib/types";
import { DataSourceModal } from "../DataSourceModal";
import { EntryModal } from "./EntryModal";
import { ImportEntriesModal } from "./ImportEntriesModal";
import { downloadEntryTemplate } from "./entryTemplate";
import { LinkKpiModal } from "./LinkKpiModal";
import { ManageColumnsModal } from "./ManageColumnsModal";
import { DeleteDataSourceDialog } from "./DeleteDataSourceDialog";
import { EntriesTable, formatEntryCreatedAt } from "./EntriesTable";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

// The Columns and Linked KPIs tables each scroll in one box, both ways, so the
// horizontal scrollbar sits at the bottom of the visible box rather than below
// the last row. Literal classes so Tailwind's scanner emits them.
const SCROLL_BOX = "max-h-[60vh] overflow-y-auto rounded-lg [scrollbar-gutter:stable]";
/** Sticky header cells need separated borders: a collapsed border scrolls away. */
const SCROLL_TABLE = "!border-separate border-spacing-0";
const STICKY_TH = "sticky top-0 z-10 bg-surface-lowest";


export default function DataSourceDetailPage({
  params,
}: {
  params: { dataSourceId: string };
}) {
  return (
    <RequirePermission action="view_dashboards">
      <DataSourceDetail id={Number(params.dataSourceId)} />
    </RequirePermission>
  );
}

function DataSourceDetail({ id }: { id: number }) {
  const router = useRouter();
  const t = useT();
  const { can, user } = useAuth();
  const sourceQ = useDataSource(id);
  const membershipsQ = useCommitteeMemberships();
  const columnsQ = useDataSourceColumns(id);
  const linksQ = useDataSourceLinks(id);
  const committeesQ = useCommittees();
  const update = useUpdateDataSource();
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState("data");
  const [showColumns, setShowColumns] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [editing, setEditing] = useState<DataSourceEntry | null>(null);
  const [editingLink, setEditingLink] = useState<DataSourceLink | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [findData, setFindData] = useState("");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const source = sourceQ.data;
  const columns = useMemo(() => columnsQ.data ?? [], [columnsQ.data]);
  const links = linksQ.data ?? [];

  useBreadcrumbLabel(
    `/kpi-management/data-sources/${id}`,
    source?.name ?? undefined,
  );

  // Columns, KPI links and the source's own details: admins, plus this
  // source's own committee's Committee and Secretary — the same rule the
  // routes enforce. Exact membership row only, as the routes read it, so no
  // control offers a save that would be refused.
  const positionHere =
    membershipsQ.data?.find(
      (m) => m.facultyId === user.facultyId && m.committeeId === source?.committeeId,
    )?.position ?? null;
  const managerAccess = source ? sourceManagerAccess(user.role, positionHere) : null;
  const canManageSource = managerAccess !== null;
  // Deleting: an admin, the source's creator, or its committee's secretary —
  // the same rule the DELETE route enforces (canDeleteDataSource).
  const isCreator = !!source?.createdBy && source.createdBy === user.facultyId;
  const canDelete =
    !!source &&
    canDeleteDataSource(
      user.role,
      user.facultyId,
      source.createdBy,
      managerAccess === "secretary",
    );
  // A secretary acting only as such (not admin, not creator) may not remove
  // what feeds another committee's KPI; the dialog greys those modes out.
  const deleteAsSecretaryOnly = managerAccess === "secretary" && !isCreator;
  // Where the edit form may move this source: anywhere for an admin, else only
  // between committees where this person is secretary.
  const editCommittees = useMemo(() => {
    const all = committeesQ.data ?? [];
    if (managerAccess !== "secretary") return all;
    const mine = secretaryCommitteeIds(user.role, membershipsQ.data ?? [], user.facultyId);
    return all.filter((c) => mine.includes(c.id));
  }, [committeesQ.data, managerAccess, membershipsQ.data, user.facultyId, user.role]);
  // A secretary may only link KPIs and metrics of their own committees.
  const linkableCommitteeIds =
    managerAccess === "secretary" ? (user.committeeIds ?? []) : undefined;
  // can() already blocks a committee user acting on another committee.
  const canRecord = !!source && can("submit_metrics", { committeeId: source.committeeId });

  const entriesQ = useDataSourceEntries(id);
  const entries = useMemo(() => entriesQ.data ?? [], [entriesQ.data]);

  // Derived cells store a code (faculty id, program abbr); the table and the CSV
  // both resolve it through this one map so the two always agree.
  const facultyQ = useFacultyRecords();
  const catalogQ = useAcademicCatalog();
  const cellLabels = useMemo(
    () => buildCellLabels(facultyQ.data ?? [], catalogQ.data),
    [facultyQ.data, catalogQ.data],
  );

  // Entries flagged incomplete: stored, but no KPI counts them yet.
  const incompleteCount = useMemo(
    () => entries.filter((e) => e.isIncomplete).length,
    [entries],
  );

  const fileSlug = source?.name.replace(/\s+/g, "-").toLowerCase() ?? "data-source";

  const exportCsv = () => {
    if (!source) return;
    const headers = ["Period", ...columns.map((c) => c.label), "Note", "Created at"];
    const rows = entries.map((e) => [
      formatEntryPeriod(e.year, e.quarter),
      ...columns.map((c) => {
        const value = e.values[c.colKey] ?? null;
        return c.dataType === "calculated" && value === null ? "" : formatCellValue(c, value, cellLabels);
      }),
      e.note ?? "",
      formatEntryCreatedAt(e.createdAt),
    ]);
    downloadCsv(`${fileSlug}.csv`, toCsv(headers, rows));
  };

  // A constrained column cannot be filled in offline unless the file says what
  // it accepts, so the template's legend enumerates every allowed value. The
  // codes come from the same two queries the entry form's pickers use, so the
  // template can never offer something the form would reject.
  const templateChoices = useMemo(
    () => buildColumnChoices(columns, catalogQ.data, facultyQ.data ?? []),
    [columns, catalogQ.data, facultyQ.data],
  );

  const downloadTemplate = () => {
    if (!source) return;
    downloadEntryTemplate({
      sourceName: source.name,
      grain: source.periodGrain,
      columns,
      choices: templateChoices,
    });
  };

  return (
    <QueryBoundary isLoading={sourceQ.isLoading} isError={sourceQ.isError}>
      {!source ? null : (
        <>
          <PageHeader
            title={source.name}
            description={
              source.description ??
              t("dataSources.detail.fallbackDescription", {
                committee: source.committeeName ?? source.committeeId,
              })
            }
            actions={
              <div className="flex flex-wrap items-center gap-sm">
                <Button
                  variant="ghost"
                  icon="arrow_back"
                  onClick={() => router.push("/kpi-management/data-sources")}
                >
                  {t("dataSources.detail.backToList")}
                </Button>
                {canManageSource && (
                  <>
                    <ActionDivider />
                    <Button
                      variant="ghost"
                      icon="edit"
                      onClick={() => setEditingSource(true)}
                    >
                      {t("dataSources.detail.editDetails")}
                    </Button>
                  </>
                )}
                {canDelete && (
                  <>
                    <ActionDivider />
                    <Button
                      variant="ghost"
                      icon="delete"
                      className="text-error hover:text-error"
                      onClick={() => setDeleting(true)}
                    >
                      {t("dataSources.detail.delete")}
                    </Button>
                  </>
                )}
                {entries.length > 0 && (
                  <>
                    <ActionDivider />
                    <Button variant="ghost" icon="download" onClick={exportCsv}>
                      {t("dataSources.detail.exportCsv")}
                    </Button>
                  </>
                )}
                {tab === "data" && canRecord && columns.length > 0 && (
                  <>
                    <ActionDivider />
                    <Button variant="ghost" icon="description" onClick={downloadTemplate}>
                      {t("dataSources.detail.template")}
                    </Button>
                    <ActionDivider />
                    <Button
                      variant="ghost"
                      icon="upload_file"
                      onClick={() => setImporting(true)}
                    >
                      {t("dataSources.detail.uploadCsv")}
                    </Button>
                    <Button icon="add" onClick={() => setAdding(true)}>
                      {t("dataSources.detail.addEntry")}
                    </Button>
                  </>
                )}
                {tab === "columns" && canManageSource && (
                  <Button icon="edit" onClick={() => setShowColumns(true)}>
                    {t("dataSources.detail.manageColumns")}
                  </Button>
                )}
                {tab === "links" && canManageSource && (
                  <Button icon="add_link" onClick={() => setShowLink(true)}>
                    {t("dataSources.detail.linkKpi")}
                  </Button>
                )}
              </div>
            }
          />

          <div className="mb-md flex flex-col gap-sm sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-wrap items-center gap-sm text-body-sm text-mute sm:flex-1 sm:flex-nowrap">
              <Badge className="shrink-0" tone={source.status === "active" ? "success" : "neutral"}>
                {t(`dataSources.status.${source.status}`)}
              </Badge>
              <span className="min-w-0 truncate">{source.committeeName ?? source.committeeId}</span>
              <span className="shrink-0">·</span>
              <span className="shrink-0">
                {t(`dataSources.detail.grainEntries.${source.periodGrain}`)}
              </span>
            </div>
            {tab === "data" && incompleteCount > 0 && (
              <button
                type="button"
                aria-pressed={onlyIncomplete}
                title={t("dataSources.detail.incompleteHint")}
                onClick={() => setOnlyIncomplete((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-xs rounded-full border px-md py-xs text-caption-sm font-medium ${
                  // Always orange, since it flags rows that no KPI counts yet;
                  // the tint is what shows the filter is switched on.
                  onlyIncomplete
                    ? "border-warning bg-warning/15 text-warning"
                    : "border-warning text-warning hover:bg-warning/10"
                }`}
              >
                <Icon name="warning" className="text-[16px]" />
                {t("dataSources.detail.incompleteChip", { count: incompleteCount })}
              </button>
            )}
            {tab === "data" && columns.length > 0 && (
              <div className="w-full sm:ml-md sm:w-80 sm:shrink-0">
                <SearchInput
                  aria-label={t("dataSources.detail.findData")}
                  placeholder={t("dataSources.detail.findData")}
                  value={findData}
                  onChange={(event) => setFindData(event.target.value)}
                />
              </div>
            )}
          </div>

          <Tabs
            className="mb-md"
            active={tab}
            onChange={setTab}
            items={[
              { id: "data", label: t("dataSources.detail.tabData"), count: entries.length },
              { id: "columns", label: t("dataSources.detail.tabColumns"), count: columns.length },
              { id: "links", label: t("dataSources.detail.tabLinks"), count: links.length },
            ]}
          />

          {tab === "data" && (
            <Card elevated className="overflow-visible">
              <QueryBoundary isLoading={entriesQ.isLoading} isError={entriesQ.isError}>
                {columns.length === 0 ? (
                  <EmptyState
                    icon="view_column"
                    title={t("dataSources.detail.noColumnsTitle")}
                    message={t("dataSources.detail.noColumnsDataMessage")}
                    action={
                      canManageSource ? (
                        <Button icon="edit" onClick={() => setShowColumns(true)}>
                          {t("dataSources.detail.manageColumns")}
                        </Button>
                      ) : undefined
                    }
                  />
                ) : entries.length === 0 ? (
                  <EmptyState
                    icon="table_rows"
                    title={t("dataSources.detail.noDataTitle")}
                    message={
                      canRecord
                        ? t("dataSources.detail.noDataCanRecord")
                        : t("dataSources.detail.noDataCannotRecord")
                    }
                    action={
                      canRecord ? (
                        <Button icon="add" onClick={() => setAdding(true)}>
                          {t("dataSources.detail.addEntry")}
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <EntriesTable
                    columns={columns}
                    entries={entries}
                    canRecord={canRecord}
                    dataSourceId={id}
                    cellLabels={cellLabels}
                    query={findData}
                    onlyIncomplete={onlyIncomplete && incompleteCount > 0}
                    onEdit={setEditing}
                  />
                )}
              </QueryBoundary>
            </Card>
          )}

          {tab === "columns" && (
            <Card elevated className="overflow-hidden">
              {columns.length === 0 ? (
                <EmptyState
                  icon="view_column"
                  title={t("dataSources.detail.noColumnsTitle")}
                  message={t("dataSources.detail.noColumnsColumnsMessage")}
                  action={
                    canManageSource ? (
                      <Button icon="edit" onClick={() => setShowColumns(true)}>
                        {t("dataSources.detail.manageColumns")}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <Table className={SCROLL_TABLE} scrollClassName={SCROLL_BOX}>
                  <thead>
                    <tr>
                      <Th className={STICKY_TH}>{t("dataSources.detail.colLabel")}</Th>
                      <Th className={cn(STICKY_TH, "whitespace-nowrap")}>
                        {t("dataSources.detail.colStoredAs")}
                      </Th>
                      <Th align="center" className={STICKY_TH}>{t("dataSources.detail.colType")}</Th>
                      <Th align="center" className={STICKY_TH}>{t("dataSources.detail.colUnit")}</Th>
                      <Th align="center" className={STICKY_TH}>{t("dataSources.detail.colRequired")}</Th>
                      <Th align="center" className={cn(STICKY_TH, "whitespace-nowrap")}>
                        {t("dataSources.detail.colMultiple")}
                      </Th>
                      <Th className={STICKY_TH}>{t("dataSources.detail.colOptions")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {columns.map((c) => (
                      <tr key={c.id}>
                        <Td className="min-w-[12rem] font-medium">{c.label}</Td>
                        <Td className="whitespace-nowrap text-mute">
                          <code>{c.colKey}</code>
                        </Td>
                        <Td align="center" className="whitespace-nowrap">
                          {t(`dataSources.columnType.${c.dataType}`)}
                        </Td>
                        <Td align="center" className="whitespace-nowrap text-mute">
                          {c.unit ?? "—"}
                        </Td>
                        <Td align="center" className="whitespace-nowrap">
                          {c.isRequired ? t("dataSources.detail.yes") : "—"}
                        </Td>
                        <Td align="center" className="whitespace-nowrap">
                          {c.isMultiple ? t("dataSources.detail.yes") : "—"}
                        </Td>
                        <Td className="min-w-[16rem] text-mute">{c.options?.join(", ") ?? "—"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          )}

          {tab === "links" && (
            <Card elevated className="overflow-hidden">
              <QueryBoundary isLoading={linksQ.isLoading} isError={linksQ.isError}>
                {links.length === 0 ? (
                  <EmptyState
                    icon="add_link"
                    title={t("dataSources.detail.noLinksTitle")}
                    message={t("dataSources.detail.noLinksMessage")}
                    action={
                      canManageSource ? (
                        <Button icon="add_link" onClick={() => setShowLink(true)}>
                          {t("dataSources.detail.linkKpi")}
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <LinksTable
                    dataSourceId={id}
                    links={links}
                    columns={columns}
                    cellLabels={cellLabels}
                    canManage={canManageSource}
                    onEdit={setEditingLink}
                  />
                )}
              </QueryBoundary>
            </Card>
          )}

          <DataSourceModal
            open={editingSource}
            source={source}
            committees={editCommittees}
            submitting={update.isPending}
            onClose={() => setEditingSource(false)}
            onSubmit={(patch) =>
              update.mutate(
                { id, patch },
                { onSuccess: () => setEditingSource(false) },
              )
            }
          />

          {canDelete && (
            <DeleteDataSourceDialog
              open={deleting}
              onClose={() => setDeleting(false)}
              source={source}
              entries={entries}
              columnCount={columns.length}
              linkCount={links.length}
              blockedForeignFeeds={
                deleteAsSecretaryOnly ? foreignFeedCount(links, user.committeeIds ?? []) : 0
              }
              onDeleted={(mode) => {
                setDeleting(false);
                if (mode === "all") router.push("/kpi-management/data-sources");
              }}
            />
          )}

          <ManageColumnsModal
            open={showColumns}
            onClose={() => setShowColumns(false)}
            dataSourceId={id}
            columns={columns}
            previewValues={entries[0]?.values}
          />

          <LinkKpiModal
            open={showLink || !!editingLink}
            onClose={() => {
              setShowLink(false);
              setEditingLink(null);
            }}
            dataSourceId={id}
            committeeId={source?.committeeId ?? null}
            allowedCommitteeIds={linkableCommitteeIds}
            link={editingLink}
          />

          <ImportEntriesModal
            open={importing}
            onClose={() => setImporting(false)}
            dataSourceId={id}
            periodGrain={source.periodGrain}
            columns={columns}
            choices={templateChoices}
            entries={entries}
            cellLabels={cellLabels}
            onDownloadTemplate={downloadTemplate}
          />

          {(adding || editing) && (
            <EntryModal
              open
              onClose={() => {
                setAdding(false);
                setEditing(null);
              }}
              dataSourceId={id}
              periodGrain={source.periodGrain}
              columns={columns}
              entry={editing}
              entries={entries}
            />
          )}
        </>
      )}
    </QueryBoundary>
  );
}


// A thin vertical rule between header action buttons. Each usage is baked
// into the same conditional block as the button(s) it introduces, so it only
// ever renders alongside a visible neighbor on both sides — never orphaned
// when an admin-only or state-dependent action is hidden.
function ActionDivider() {
  return <div aria-hidden="true" className="h-6 w-px shrink-0 bg-hairline" />;
}

function LinksTable({
  dataSourceId,
  links,
  columns,
  cellLabels,
  canManage,
  onEdit,
}: {
  dataSourceId: number;
  links: DataSourceLink[];
  columns: DataSourceColumn[];
  cellLabels: Record<string, string>;
  /** Edit/Remove per row: an admin, or this source's Committee and Secretary. */
  canManage: boolean;
  onEdit: (link: DataSourceLink) => void;
}) {
  const confirm = useConfirm();
  const t = useT();
  const remove = useDeleteDataSourceLink();

  return (
    <Table className={SCROLL_TABLE} scrollClassName={SCROLL_BOX}>
      <thead>
        <tr>
          <Th className={cn(STICKY_TH, "whitespace-nowrap")}>{t("dataSources.detail.linkColSet")}</Th>
          <Th className={STICKY_TH}>{t("dataSources.detail.linkColKpi")}</Th>
          <Th className={STICKY_TH}>{t("dataSources.detail.linkColMetric")}</Th>
          <Th className={STICKY_TH}>{t("dataSources.detail.linkColFeeds")}</Th>
          <Th className={STICKY_TH}>{t("dataSources.detail.linkColNote")}</Th>
          {canManage && (
            <Th align="right" className={STICKY_TH}>
              {t("dataSources.detail.linkColActions")}
            </Th>
          )}
        </tr>
      </thead>
      <tbody>
        {links.map((l) => (
          <tr key={l.id}>
            <Td className="whitespace-nowrap text-mute">{l.setName ?? "—"}</Td>
            <Td className="min-w-[18rem] font-medium">{l.kpiName ?? "—"}</Td>
            <Td className="min-w-[14rem]">{l.metricName ?? "—"}</Td>
            <Td className="min-w-[16rem]">
              {l.mappings.length === 0 ? (
                <span className="text-caption-sm text-mute">
                  {t("dataSources.detail.evidenceOnly")}
                </span>
              ) : (
                <div className="flex flex-col gap-xxs">
                  {l.mappings.map((m, i) => (
                    <span key={i} className="text-caption-sm">
                      {describeMapping(m, columns, cellLabels, t)}
                    </span>
                  ))}
                </div>
              )}
            </Td>
            <Td className="min-w-[10rem] text-mute">{l.note ?? "—"}</Td>
            {canManage && (
              <Td align="right" className="whitespace-nowrap">
                <div className="inline-flex items-center gap-xxs">
                  <button
                    type="button"
                    aria-label={t("dataSources.detail.editLink")}
                    title={t("dataSources.detail.editLink")}
                    onClick={() => onEdit(l)}
                    className="grid h-8 w-8 place-items-center rounded-md text-mute hover:bg-surface-container-high hover:text-on-surface"
                  >
                    <Icon name="edit" className="text-[18px]" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("dataSources.detail.removeLink")}
                    title={t("dataSources.detail.removeLink")}
                    onClick={async () => {
                      const ok = await confirm({
                        title: t("dataSources.detail.removeLinkTitle"),
                        message: t("dataSources.detail.removeLinkMessage"),
                        tone: "danger",
                        confirmLabel: t("dataSources.detail.removeLinkConfirm"),
                      });
                      if (ok) remove.mutate({ dataSourceId, linkId: l.id });
                    }}
                    className="grid h-8 w-8 place-items-center rounded-md text-mute hover:bg-surface-container-high hover:text-error"
                  >
                    <Icon name="link_off" className="text-[18px]" />
                  </button>
                </div>
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
