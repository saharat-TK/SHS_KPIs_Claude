"use client";

import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Icon } from "@/components/ui";
import type { AttentionItem } from "@/lib/kpi/dashboard";
import { useT } from "@/lib/i18n/useT";
import { formatNumber } from "@/lib/utils";

const MAX_VISIBLE = 5;

export function NeedsAttentionCard({
  items,
  onOpenKpi,
  onViewAll,
}: {
  items: AttentionItem[];
  onOpenKpi: (kpiId: number) => void;
  onViewAll: (filter: "at_risk" | "watch" | "no_data") => void;
}) {
  const t = useT();
  const visible = items.slice(0, MAX_VISIBLE);
  const remaining = items.length - visible.length;

  const badgeFor = (item: AttentionItem) => {
    if (item.health === "at_risk") {
      return (
        <Badge tone="error">
          {t("dashboard.status.at_risk")}
          {item.pct != null ? ` · ${formatNumber(item.pct, 0)}%` : ""}
        </Badge>
      );
    }
    if (item.recordingState === "missing") {
      return <Badge tone="neutral">{t("dashboard.attention.missingBadge")}</Badge>;
    }
    return (
      <Badge tone="warning">
        {t("dashboard.status.watch")}
        {item.pct != null ? ` · ${formatNumber(item.pct, 0)}%` : ""}
      </Badge>
    );
  };

  const defaultFilter = (): "at_risk" | "watch" | "no_data" => {
    const first = items[0];
    if (!first) return "at_risk";
    if (first.health === "at_risk") return "at_risk";
    if (first.recordingState === "missing") return "no_data";
    return "watch";
  };

  return (
    <Card className="flex flex-col rounded-xl border border-black/[0.07] shadow-card animate-fade-up [animation-delay:120ms]">
      <CardHeader
        title={t("dashboard.attention.title")}
        subtitle={
          items.length > 0
            ? t("dashboard.attention.subtitle", { count: items.length })
            : undefined
        }
        className="border-b-black/[0.06]"
      />
      <CardBody className="flex flex-1 flex-col gap-xs pt-sm">
        {items.length === 0 ? (
          <EmptyState
            icon="check_circle"
            title={t("dashboard.attention.allClearTitle")}
            message={t("dashboard.attention.allClearMessage")}
          />
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-black/[0.06]">
              {visible.map((item) => (
                <li key={item.kpiId}>
                  <button
                    type="button"
                    onClick={() => onOpenKpi(item.kpiId)}
                    className="group flex w-full items-start justify-between gap-sm rounded-lg px-xs py-sm text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-caption-sm font-medium leading-snug text-on-surface group-hover:text-primary">
                        {item.name}
                      </p>
                      <div className="mt-xs">{badgeFor(item)}</div>
                    </div>
                    <Icon
                      name="chevron_right"
                      size={18}
                      className="mt-tiny shrink-0 text-stone transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex items-center justify-between pt-sm">
              <span className="text-caption-sm text-mute">
                {remaining > 0 ? t("dashboard.attention.andMore", { count: remaining }) : ""}
              </span>
              <Button
                variant="ghost"
                size="sm"
                iconRight="chevron_right"
                onClick={() => onViewAll(defaultFilter())}
              >
                {t("dashboard.attention.viewAllInTable")}
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
