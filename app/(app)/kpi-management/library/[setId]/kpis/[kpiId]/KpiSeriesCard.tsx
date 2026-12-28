"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Modal,
  SearchInput,
  useConfirm,
} from "@/components/ui";
import {
  useKpiSeriesCandidates,
  useKpiSeriesMembers,
  useUpdateLibraryKpiSeries,
} from "@/lib/data/hooks";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

/**
 * Shows which KPIs across other 5-year strategic sets share the same
 * cross-set `series_id`, and lets admins link this KPI to another set's KPI
 * or unlink it into a fresh series.
 */
export function KpiSeriesCard({
  setId,
  kpiId,
  seriesId,
}: {
  setId: number;
  kpiId: number;
  seriesId?: string;
}) {
  const t = useT();
  const confirm = useConfirm();
  const membersQ = useKpiSeriesMembers(seriesId);
  const updateSeries = useUpdateLibraryKpiSeries(setId);

  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>("");

  const candidatesQ = useKpiSeriesCandidates(setId, { enabled: modalOpen });

  const members = membersQ.data ?? [];
  const otherMembers = members.filter((m) => m.kpiId !== kpiId);

  const filteredCandidates = useMemo(() => {
    const list = candidatesQ.data ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const span = `${c.startYear}-${c.endYear} ${c.startYear}–${c.endYear}`;
      return (
        c.name.toLowerCase().includes(q) ||
        c.setName.toLowerCase().includes(q) ||
        span.includes(q) ||
        (c.rankingCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [candidatesQ.data, query]);

  const openModal = () => {
    setQuery("");
    setSelectedSeriesId("");
    setModalOpen(true);
  };

  const confirmLink = () => {
    if (!selectedSeriesId) return;
    updateSeries.mutate(
      { id: kpiId, seriesId: selectedSeriesId },
      { onSuccess: () => setModalOpen(false) },
    );
  };

  const askUnlink = async () => {
    const ok = await confirm({
      title: t("kpiDetail.continuityUnlinkTitle"),
      message: t("kpiDetail.continuityUnlinkMessage"),
      confirmLabel: t("kpiDetail.continuityUnlinkConfirm"),
    });
    if (ok) {
      updateSeries.mutate({ id: kpiId, seriesId: "new" });
    }
  };

  return (
    <>
      <Card elevated>
        <CardHeader
          title={t("kpiDetail.continuityTitle")}
          subtitle={
            otherMembers.length > 0
              ? t("kpiDetail.continuityLinkedCount", { count: members.length })
              : t("kpiDetail.continuitySubtitle")
          }
        />
        <CardBody className="flex flex-col gap-md">
          {otherMembers.length === 0 ? (
            <p className="text-caption-sm text-mute">
              {t("kpiDetail.continuityOnlyThisSet")}
            </p>
          ) : (
            <div className="flex flex-col gap-xs">
              {otherMembers.map((m) => (
                <Link
                  key={m.kpiId}
                  href={`/kpi-management/library/${m.setId}/kpis/${m.kpiId}`}
                  className="rounded border border-hairline bg-surface-soft/50 px-sm py-xs transition-colors hover:bg-surface-soft"
                >
                  <div className="flex items-center justify-between gap-xs">
                    <span className="truncate text-caption-sm font-medium text-mute">
                      {m.startYear}–{m.endYear} · {m.setName}
                    </span>
                    {m.rankingCode && (
                      <Badge tone="neutral">
                        <span className="font-sans font-medium tabular-nums">{m.rankingCode}</span>
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-body-sm text-on-surface mt-tiny">{m.name}</p>
                </Link>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-xs">
            <Button
              variant="outline"
              size="sm"
              icon="link"
              disabled={updateSeries.isPending}
              onClick={openModal}
            >
              {t("kpiDetail.continuityLinkButton")}
            </Button>
            {otherMembers.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                icon="link_off"
                disabled={updateSeries.isPending}
                onClick={() => void askUnlink()}
              >
                {t("kpiDetail.continuityUnlinkButton")}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("kpiDetail.continuityModalTitle")}
        subtitle={t("kpiDetail.continuityModalSubtitle")}
        size="lg"
        gutter="roomy"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {t("kpiDetail.continuityCancel")}
            </Button>
            <Button
              icon="link"
              disabled={!selectedSeriesId || updateSeries.isPending}
              onClick={confirmLink}
            >
              {t("kpiDetail.continuityLinkAction")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-md">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("kpiDetail.continuitySearchPlaceholder")}
          />
          <div className="flex max-h-[360px] flex-col gap-xs overflow-y-auto scroll-thin pr-tiny">
            {candidatesQ.isLoading ? (
              <p className="p-md text-center text-caption-sm text-mute">Loading…</p>
            ) : filteredCandidates.length === 0 ? (
              <p className="p-md text-center text-caption-sm text-mute">
                {t("kpiDetail.continuityNoCandidates")}
              </p>
            ) : (
              filteredCandidates.map((c) => {
                const selected = selectedSeriesId === c.seriesId;
                return (
                  <button
                    key={c.kpiId}
                    type="button"
                    onClick={() => setSelectedSeriesId(c.seriesId)}
                    className={cn(
                      "rounded border px-md py-sm text-left transition-colors",
                      selected
                        ? "border-primary-container bg-primary-container/10"
                        : "border-hairline bg-surface-lowest hover:bg-surface-soft",
                    )}
                  >
                    <div className="flex items-center justify-between gap-sm">
                      <span className="truncate text-caption-sm font-medium text-mute">
                        {c.startYear}–{c.endYear} · {c.setName}
                      </span>
                      <div className="flex shrink-0 items-center gap-xs">
                        {c.rankingCode && (
                          <Badge tone="neutral">
                            <span className="font-sans font-medium tabular-nums">{c.rankingCode}</span>
                          </Badge>
                        )}
                        {c.unit && <Badge tone="info">{c.unit}</Badge>}
                      </div>
                    </div>
                    <p className="text-body-sm font-medium text-on-surface mt-tiny">
                      {c.name}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
