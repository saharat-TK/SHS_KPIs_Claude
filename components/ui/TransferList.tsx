"use client";

import { useState } from "react";
import { SearchInput } from "./Input";
import { Icon } from "./Icon";
import { cn } from "@/lib/utils";

export interface TransferListItem {
  id: string;
  label: string;
}

/** Two side-by-side lists: pick from Available, manage the Selected ones.
 *
 *  Every layout prop is optional and defaults to the plain look (two equal
 *  halves, 220px lists, click a selected name to send it back). Class props
 *  must be literal Tailwind classes in the caller's source, so the scanner
 *  emits them. */
export function TransferList<T extends TransferListItem>({
  available,
  selected,
  onMoveToSelected,
  onMoveToAvailable,
  renderSelectedExtra,
  availableTitle = "Available",
  selectedTitle = "Selected",
  extraClassName = "w-[160px]",
  columnsClassName = "sm:grid-cols-2",
  listHeightClassName = "h-[220px]",
  selectedColumns,
  removeLabel,
  selectedGridClassName,
}: {
  available: T[];
  selected: T[];
  onMoveToSelected: (item: T) => void;
  onMoveToAvailable: (item: T) => void;
  renderSelectedExtra?: (item: T) => React.ReactNode;
  availableTitle?: string;
  selectedTitle?: string;
  /** Width of the renderSelectedExtra area (and its column heading). */
  extraClassName?: string;
  /** Grid template of the two halves at sm and up, e.g. a 1/3 : 2/3 split. */
  columnsClassName?: string;
  /** Height of both scroll boxes. */
  listHeightClassName?: string;
  /** Column headings above the selected rows, laid out like the rows so they
   *  line up: `name` over the names, `extra` over the extra area. */
  selectedColumns?: { name: string; extra?: React.ReactNode };
  /** Show an explicit remove (×) button at the end of each selected row,
   *  labelled `${removeLabel} ${item.label}`; the name becomes plain text.
   *  Without it, clicking the name sends the item back. */
  removeLabel?: string;
  /** Lay each selected row (and the headings) out as a grid with this
   *  template, e.g. "grid-cols-[minmax(0,3fr)_112px_minmax(0,2fr)_32px]".
   *  The cells are: the name, each element renderSelectedExtra returns (a
   *  fragment becomes several cells, with no wrapper), then the remove button.
   *  Flexible tracks share the width, so no column is starved by a fixed
   *  block. Without it, rows use the flex layout and extraClassName. */
  selectedGridClassName?: string;
}) {
  const [searchAvailable, setSearchAvailable] = useState("");
  const [searchSelected, setSearchSelected] = useState("");

  const filteredAvailable = available.filter((i) =>
    i.label.toLowerCase().includes(searchAvailable.trim().toLowerCase()),
  );
  const filteredSelected = selected.filter((i) =>
    i.label.toLowerCase().includes(searchSelected.trim().toLowerCase()),
  );

  const grid = !!selectedGridClassName;
  /** Width of the remove column, shared by the button and the heading spacer.
   *  In grid mode the template's track sizes it instead. */
  const REMOVE_COL = grid ? "w-full" : "w-8 shrink-0";
  /** Row/heading container: the caller's grid, or the default flex row. */
  const rowLayout = grid
    ? cn("grid items-center gap-sm", selectedGridClassName)
    : "flex items-center gap-sm";
  /** Extra content: straight into the grid as cells, or in a sized flex block. */
  const extraCell = (content: React.ReactNode) =>
    grid ? content : <div className={cn(extraClassName, "shrink-0")}>{content}</div>;

  return (
    <div className={cn("grid grid-cols-1 gap-lg", columnsClassName)}>
      <div className="flex min-w-0 flex-col gap-sm">
        <p className="text-label-md text-on-surface">{availableTitle}</p>
        <SearchInput
          placeholder="Search…"
          value={searchAvailable}
          onChange={(e) => setSearchAvailable(e.target.value)}
        />
        <div
          className={cn(
            "overflow-y-auto scroll-thin rounded border border-hairline",
            listHeightClassName,
          )}
        >
          {filteredAvailable.length === 0 ? (
            <p className="p-md text-caption-sm text-mute">No one available</p>
          ) : (
            filteredAvailable.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => onMoveToSelected(item)}
                className="flex w-full items-center justify-between gap-sm px-md py-sm text-left text-body-sm text-on-surface hover:bg-surface-soft border-b border-hairline last:border-b-0"
              >
                <span className="truncate">{item.label}</span>
                <Icon name="chevron_right" size={18} className="shrink-0 text-mute" />
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-sm">
        <p className="text-label-md text-on-surface">{selectedTitle}</p>
        <SearchInput
          placeholder="Search…"
          value={searchSelected}
          onChange={(e) => setSearchSelected(e.target.value)}
        />
        <div
          className={cn(
            "overflow-y-auto scroll-thin rounded border border-hairline",
            listHeightClassName,
          )}
        >
          {selectedColumns && filteredSelected.length > 0 && (
            <div
              className={cn(
                rowLayout,
                "sticky top-0 z-10 border-b border-hairline bg-surface-lowest px-md py-xs text-caption-sm font-medium uppercase tracking-wider text-mute",
              )}
            >
              <span className="min-w-0 flex-1">{selectedColumns.name}</span>
              {renderSelectedExtra && extraCell(selectedColumns.extra)}
              {removeLabel && <span aria-hidden className={REMOVE_COL} />}
            </div>
          )}
          {filteredSelected.length === 0 ? (
            <p className="p-md text-caption-sm text-mute">No one selected</p>
          ) : (
            filteredSelected.map((item) => (
              <div
                key={item.id}
                className={cn(rowLayout, "px-md py-sm border-b border-hairline last:border-b-0")}
              >
                {removeLabel ? (
                  <span
                    title={item.label}
                    className="min-w-0 flex-1 truncate text-body-sm text-on-surface"
                  >
                    {item.label}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onMoveToAvailable(item)}
                    className="flex items-center gap-sm flex-1 min-w-0 text-left text-body-sm text-on-surface hover:text-error"
                  >
                    <Icon name="chevron_left" size={18} className="shrink-0 text-mute" />
                    <span className="truncate">{item.label}</span>
                  </button>
                )}
                {renderSelectedExtra && extraCell(renderSelectedExtra(item))}
                {removeLabel && (
                  <button
                    type="button"
                    aria-label={`${removeLabel} ${item.label}`}
                    title={`${removeLabel} ${item.label}`}
                    onClick={() => onMoveToAvailable(item)}
                    className={cn(
                      REMOVE_COL,
                      "grid h-8 place-items-center rounded-md text-mute transition-colors hover:bg-surface-soft hover:text-error",
                    )}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
