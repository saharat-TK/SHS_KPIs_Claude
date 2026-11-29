// Class strings shared by the Batch Add and Batch Edit grids, so the two stay
// alike. Each class is written out in full so Tailwind finds it.

/** The sticky KPI-name column, opaque so columns scrolling under it stay hidden. */
const NAME_STICKY = "bg-surface-lowest sm:sticky sm:left-0";
/** Its separator shadow on the right. */
const NAME_SEPARATOR =
  "sm:shadow-[1px_0_0_theme(colors.hairline),4px_0_6px_-4px_rgba(0,0,0,0.12)]";
/** The separator plus a 3px red edge on the left (one shadow value: cn does
 *  not merge Tailwind classes, so two shadow classes would fight). */
const NAME_SEPARATOR_ERROR_EDGE =
  "shadow-[inset_3px_0_0_theme(colors.error)] sm:shadow-[inset_3px_0_0_theme(colors.error),1px_0_0_theme(colors.hairline),4px_0_6px_-4px_rgba(0,0,0,0.12)]";
/** Error #e52020 at 8%, laid over the cell's solid background rather than
 *  replacing it, so the sticky cell stays opaque. */
const NAME_ERROR_FILL =
  "[background-image:linear-gradient(rgb(229_32_32/0.08),rgb(229_32_32/0.08))]";

/** A row that breaks a rule (the error in its Status): a light red tint. */
export const ROW_ERROR = "bg-error/[0.08]";

/** Classes for the sticky name cell (header or body).
 *  `error` tints it like its row; `edge` also draws the red left edge, for a
 *  grid without its own marker bar. */
export function nameCellClass({ error = false, edge = false } = {}): string {
  if (!error) return `${NAME_STICKY} ${NAME_SEPARATOR}`;
  return `${NAME_STICKY} ${NAME_ERROR_FILL} ${edge ? NAME_SEPARATOR_ERROR_EDGE : NAME_SEPARATOR}`;
}
