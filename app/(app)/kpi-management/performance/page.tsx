"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Card,
  Table,
  Th,
  Td,
  Tr,
  Button,
  Badge,
  QueryBoundary,
  EmptyState,
  Modal,
  Field,
  Input,
  Select,
  ActionMenu,
} from "@/components/ui";
import { RequirePermission } from "@/components/shell/Guard";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  usePerformanceRecords,
  useActivatePerformanceRecord,
  usePerformancePeriods,
  useSavePerformancePeriods,
  useStrategicSets,
  useUpdatePerformanceRecord,
  useDeletePerformanceRecord,
} from "@/lib/data/hooks";
import {
  describeRecordDeletion,
  recordDeleteBlockReason,
} from "@/lib/kpi/performanceRecordStatus";
import { deletionConfirmed } from "@/lib/kpi/setRules";
import { formatDate } from "@/lib/utils";
import type {
  PerformancePeriod,
  PerformanceRecord,
  PerformanceStatus,
  StrategicSet,
} from "@/lib/types";

const STATUS_TONE: Record<PerformanceStatus, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  completed: "warning",
};

export default function PerformancePage() {
  return (
    <RequirePermission action="view_dashboards">
      <Performance />
    </RequirePermission>
  );
}

function Performance() {
  const router = useRouter();
  const { can } = useAuth();
  const recordsQ = usePerformanceRecords();
  const setsQ = useStrategicSets();
  const activate = useActivatePerformanceRecord();
  const updateRecord = useUpdatePerformanceRecord();
  const deleteRecord = useDeletePerformanceRecord();
  const [deleteTarget, setDeleteTarget] = useState<PerformanceRecord | null>(null);
  const [showActivate, setShowActivate] = useState(false);
  const [periodRecord, setPeriodRecord] = useState<PerformanceRecord | null>(null);
  const [statusChange, setStatusChange] = useState<{
    record: PerformanceRecord;
    status: PerformanceStatus;
  } | null>(null);

  const records = recordsQ.data ?? [];
  const isAdmin = can("configure_kpis");

  return (
    <>
      <PageHeader
        title="Performance Records"
        description="Activated snapshots of a strategic set, used for quarterly progress tracking."
        actions={
          isAdmin ? (
            <Button icon="add" onClick={() => setShowActivate(true)}>
              Activate Record
            </Button>
          ) : undefined
        }
      />

      <Card elevated className="overflow-hidden">
        <QueryBoundary isLoading={recordsQ.isLoading} isError={recordsQ.isError}>
          {records.length === 0 ? (
            <EmptyState
              icon="assessment"
              title="No performance records yet"
              message="Activate a strategic set from the KPIs Library to begin recording quarterly performance."
              action={
                isAdmin ? (
                  <Button icon="add" onClick={() => setShowActivate(true)}>
                    Activate Record
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Record Name</Th>
                  <Th align="center">Years</Th>
                  <Th align="center">Status</Th>
                  <Th align="center">KPIs</Th>
                  <Th align="center">Open Periods</Th>
                  <Th align="center">Activated</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <Tr
                    key={r.id}
                    onClick={() => router.push(`/kpi-management/performance/${r.id}`)}
                  >
                    <Td className={r.isHidden ? "font-medium text-mute" : "font-medium"}>
                      {r.name}
                    </Td>
                    <Td align="center">
                      {r.startYear}–{r.endYear}
                    </Td>
                    <Td align="center">
                      <span className="inline-flex items-center gap-xs">
                        <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                        {r.isHidden && <Badge tone="neutral">Hidden</Badge>}
                      </span>
                    </Td>
                    <Td align="center">{r.kpiCount ?? 0}</Td>
                    <Td align="center">
                      <Badge tone={(r.openPeriodCount ?? 0) > 0 ? "success" : "neutral"}>
                        {r.openPeriodCount ?? 0} / 20 open
                      </Badge>
                    </Td>
                    <Td align="center" className="text-mute">
                      {r.activatedAt ? formatDate(r.activatedAt) : "—"}
                    </Td>
                    <Td align="right">
                      <RecordActions
                        record={r}
                        isAdmin={isAdmin}
                        onOpen={() => router.push(`/kpi-management/performance/${r.id}`)}
                        onPeriods={() => setPeriodRecord(r)}
                        onSetStatus={(status) => setStatusChange({ record: r, status })}
                        onDelete={() => setDeleteTarget(r)}
                        onToggleHidden={() =>
                          updateRecord.mutate({ id: r.id, patch: { isHidden: !r.isHidden } })
                        }
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </QueryBoundary>
      </Card>

      <ActivateModal
        open={showActivate}
        sets={setsQ.data ?? []}
        submitting={activate.isPending}
        onClose={() => setShowActivate(false)}
        onActivate={(input) =>
          activate.mutate(input, {
            onSuccess: (rec) => {
              setShowActivate(false);
              router.push(`/kpi-management/performance/${(rec as PerformanceRecord).id}`);
            },
          })
        }
      />

      {periodRecord && (
        <RecordingPeriodsModal
          record={periodRecord}
          onClose={() => setPeriodRecord(null)}
        />
      )}

      {statusChange && (
        <StatusConfirmModal
          record={statusChange.record}
          status={statusChange.status}
          submitting={updateRecord.isPending}
          onClose={() => setStatusChange(null)}
          onConfirm={() =>
            updateRecord.mutate(
              { id: statusChange.record.id, patch: { status: statusChange.status } },
              { onSuccess: () => setStatusChange(null) },
            )
          }
        />
      )}

      {deleteTarget && (
        <DeleteRecordConfirmModal
          record={deleteTarget}
          submitting={deleteRecord.isPending}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() =>
            deleteRecord.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) })
          }
        />
      )}
    </>
  );
}

function RecordActions({
  record,
  isAdmin,
  onOpen,
  onPeriods,
  onSetStatus,
  onDelete,
  onToggleHidden,
}: {
  record: PerformanceRecord;
  isAdmin: boolean;
  onOpen: () => void;
  onPeriods: () => void;
  onSetStatus: (status: PerformanceStatus) => void;
  onDelete: () => void;
  onToggleHidden: () => void;
}) {
  const deleteBlock = recordDeleteBlockReason(record);
  return (
    // The panel is portaled, but React still bubbles its clicks through here to
    // the row's own navigate-on-click, so this wrapper has to stop them.
    <div className="inline-flex" onClick={(e) => e.stopPropagation()}>
      <ActionMenu
        label={`Actions for ${record.name}`}
        items={[
          { icon: "open_in_new", label: "Open record", onSelect: onOpen },
          ...(isAdmin
            ? [
                { icon: "event_available", label: "Recording periods", onSelect: onPeriods },
                {
                  icon: "change_circle",
                  label: "Set status",
                  separatorBefore: true,
                  submenu: (["active", "inactive", "completed"] as const).map((status) => ({
                    label: status.charAt(0).toUpperCase() + status.slice(1),
                    selected: status === record.status,
                    disabled: status === record.status,
                    onSelect: () => onSetStatus(status),
                  })),
                },
                record.isHidden
                  ? { icon: "visibility", label: "Show record", onSelect: onToggleHidden }
                  : {
                      icon: "visibility_off",
                      label: "Hide record",
                      title: "Hide from everyone except admins",
                      onSelect: onToggleHidden,
                    },
                {
                  icon: "delete",
                  label: "Delete record",
                  separatorBefore: true,
                  tone: "danger" as const,
                  disabled: deleteBlock !== null,
                  title: deleteBlock ?? undefined,
                  onSelect: onDelete,
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}

function StatusConfirmModal({
  record,
  status,
  submitting,
  onClose,
  onConfirm,
}: {
  record: PerformanceRecord;
  status: PerformanceStatus;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title="Change record status"
      subtitle={record.name}
      size="md"
      footer={
        <>
          <Button variant="ghost" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" disabled={submitting} onClick={onConfirm}>
            {submitting ? "Saving…" : `Set ${status}`}
          </Button>
        </>
      }
    >
      <p className="text-body-sm text-mute">
        Set this record to <span className="font-medium capitalize text-on-surface">{status}</span>?
        {status !== "active" && " Progress entry, syncing, and data-source updates will be paused until it is reactivated."}
      </p>
    </Modal>
  );
}

function DeleteRecordConfirmModal({
  record,
  submitting,
  onClose,
  onConfirm,
}: {
  record: PerformanceRecord;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const confirmed = deletionConfirmed(typed, record.name);

  return (
    <Modal
      open
      onClose={onClose}
      title="Delete performance record"
      subtitle={record.name}
      size="md"
      footer={
        <>
          <Button variant="ghost" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            icon="delete"
            className="disabled:cursor-not-allowed disabled:bg-surface-dim disabled:text-mute disabled:shadow-none"
            disabled={!confirmed || submitting}
            onClick={onConfirm}
          >
            {submitting ? "Deleting…" : "Delete record"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-lg">
        <p className="text-body-sm text-mute">
          {describeRecordDeletion(record.name, record.kpiCount ?? 0)}
        </p>
        <Field label="Type the record name to confirm">
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={record.name}
            autoFocus
          />
        </Field>
      </div>
    </Modal>
  );
}

function RecordingPeriodsModal({
  record,
  onClose,
}: {
  record: PerformanceRecord;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const periodsQ = usePerformancePeriods(record.id);
  const save = useSavePerformancePeriods();
  const [draft, setDraft] = useState<Pick<PerformancePeriod, "yearNo" | "quarterNo" | "isOpen">[]>([]);

  useEffect(() => {
    if (periodsQ.data) {
      setDraft(
        periodsQ.data.map((p) => ({
          yearNo: p.yearNo,
          quarterNo: p.quarterNo,
          isOpen: p.isOpen,
        })),
      );
    }
  }, [periodsQ.data]);

  const periodFor = (yearNo: number, quarterNo: number) =>
    draft.find((p) => p.yearNo === yearNo && p.quarterNo === quarterNo);

  // Audit metadata (opened/updated by + timestamps) lives on the loaded query,
  // not the editable draft — it reflects what's currently persisted.
  const auditFor = (yearNo: number, quarterNo: number) =>
    periodsQ.data?.find((p) => p.yearNo === yearNo && p.quarterNo === quarterNo);

  const auditText = (yearNo: number, quarterNo: number): string | undefined => {
    const p = auditFor(yearNo, quarterNo);
    if (!p) return undefined;
    const parts: string[] = [];
    if (p.isOpen && p.openedBy) {
      parts.push(`Opened by ${p.openedBy}${p.openedAt ? ` on ${formatDate(p.openedAt)}` : ""}`);
    }
    if (p.updatedBy) {
      parts.push(`Updated by ${p.updatedBy}${p.updatedAt ? ` on ${formatDate(p.updatedAt)}` : ""}`);
    }
    return parts.length ? parts.join(" · ") : undefined;
  };

  const yearAuditText = (yearNo: number): string | null => {
    const rows = (periodsQ.data ?? []).filter((p) => p.yearNo === yearNo && p.updatedAt);
    if (rows.length === 0) return null;
    const latest = rows.reduce((a, b) =>
      String(a.updatedAt) >= String(b.updatedAt) ? a : b,
    );
    if (!latest.updatedAt) return null;
    return `Last changed: Q${latest.quarterNo}${
      latest.updatedBy ? ` by ${latest.updatedBy}` : ""
    } · ${formatDate(latest.updatedAt)}`;
  };

  const setQuarter = (yearNo: number, quarterNo: number, isOpen: boolean) =>
    setDraft((items) =>
      items.map((p) => (p.yearNo === yearNo && p.quarterNo === quarterNo ? { ...p, isOpen } : p)),
    );

  const setYear = (yearNo: number, isOpen: boolean) =>
    setDraft((items) => items.map((p) => (p.yearNo === yearNo ? { ...p, isOpen } : p)));

  return (
    <Modal
      open
      onClose={onClose}
      title="Recording Periods"
      subtitle={`${record.name} · ${record.startYear}–${record.endYear}`}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon="save"
            disabled={periodsQ.isLoading || save.isPending || draft.length !== 20}
            onClick={() =>
              save.mutate(
                { id: record.id, periods: draft, updatedBy: user?.email },
                { onSuccess: onClose },
              )
            }
          >
            {save.isPending ? "Saving…" : "Save Periods"}
          </Button>
        </>
      }
    >
      <QueryBoundary isLoading={periodsQ.isLoading} isError={periodsQ.isError}>
        <div className="flex flex-col gap-md">
          {[1, 2, 3, 4, 5].map((yearNo) => {
            const quarters = [1, 2, 3, 4].map((quarterNo) => periodFor(yearNo, quarterNo));
            const allOpen = quarters.every((p) => p?.isOpen);
            return (
              <div
                key={yearNo}
                className="grid grid-cols-1 gap-md rounded border border-hairline bg-surface-lowest p-md sm:grid-cols-[150px_120px_1fr]"
              >
                <div>
                  <div className="text-label-md text-on-surface">Year {yearNo}</div>
                  <div className="text-caption-sm text-mute">{record.startYear + yearNo - 1}</div>
                </div>
                <Button
                  variant={allOpen ? "outline" : "secondary"}
                  size="sm"
                  onClick={() => setYear(yearNo, !allOpen)}
                >
                  {allOpen ? "Close Year" : "Open Year"}
                </Button>
                <div className="flex flex-col gap-xs">
                  <div className="grid grid-cols-2 gap-sm sm:grid-cols-4">
                    {[1, 2, 3, 4].map((quarterNo) => {
                      const period = periodFor(yearNo, quarterNo);
                      const isOpen = !!period?.isOpen;
                      return (
                        <button
                          key={quarterNo}
                          type="button"
                          title={auditText(yearNo, quarterNo)}
                          className={[
                            "flex h-[34px] items-center justify-center rounded border px-sm text-label-md transition-colors",
                            isOpen
                              ? "border-primary-container bg-primary text-on-primary"
                              : "border-hairline bg-surface-soft text-mute hover:text-on-surface",
                          ].join(" ")}
                          onClick={() => setQuarter(yearNo, quarterNo, !isOpen)}
                        >
                          Q{quarterNo} {isOpen ? "Open" : "Closed"}
                        </button>
                      );
                    })}
                  </div>
                  {yearAuditText(yearNo) && (
                    <div className="text-caption-sm text-stone">{yearAuditText(yearNo)}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </QueryBoundary>
    </Modal>
  );
}

function ActivateModal({
  open,
  onClose,
  onActivate,
  sets,
  submitting,
}: {
  open: boolean;
  onClose: () => void;
  onActivate: (input: { sourceSetId: number; name?: string; activatedBy?: string }) => void;
  sets: StrategicSet[];
  submitting: boolean;
}) {
  const { user } = useAuth();
  const [sourceSetId, setSourceSetId] = useState<string>("");
  const [name, setName] = useState("");
  const activeSets = useMemo(() => sets.filter((set) => set.status === "active"), [sets]);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }

    const openedNow = !wasOpen.current;
    wasOpen.current = true;
    setSourceSetId((current) => {
      const firstActiveId = activeSets[0] ? String(activeSets[0].id) : "";
      return openedNow || !activeSets.some((set) => String(set.id) === current)
        ? firstActiveId
        : current;
    });
    if (openedNow) {
      setName("");
    }
  }, [activeSets, open]);

  const valid = activeSets.some((set) => String(set.id) === sourceSetId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Activate Performance Record"
      subtitle="Snapshots the chosen set's KPIs and metrics for quarterly data entry."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid || submitting}
            onClick={() =>
              onActivate({
                sourceSetId: Number(sourceSetId),
                name: name.trim() || undefined,
                activatedBy: user?.email,
              })
            }
          >
            {submitting ? "Activating…" : "Activate"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-lg">
        {sets.length === 0 ? (
          <p className="text-body-sm text-mute">
            No strategic sets exist yet — create one in the KPIs Library first.
          </p>
        ) : activeSets.length === 0 ? (
          <p className="text-body-sm text-mute">
            No active strategic sets are available — set one to Active in the KPIs Library first.
          </p>
        ) : (
          <>
            <Field label="Strategic set">
              <Select value={sourceSetId} onChange={(e) => setSourceSetId(e.target.value)}>
                {activeSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startYear}–{s.endYear})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Record name" hint="Optional — defaults to the set name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. 2568 Performance Tracking"
              />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
