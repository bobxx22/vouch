import type { CSSProperties } from "react";

/**
 * Font size of a headline figure: as large as the layout asks for, smaller when the number is
 * long, so that "$1.2B", "$1,2 млрд" and a balance of "0.0113" all stay inside their box
 * instead of leaving it or pushing their neighbours out.
 *
 * A numeral of the stat face is 0.71em wide (measured; separators are narrower, so this errs
 * on the safe side), and `cqw` is a hundredth of the width of the nearest size container (an
 * ancestor with `[container-type:inline-size]`). `share` is therefore the part of that width,
 * in percent, that the figure may take. Keep the element's own text-size class as well: it is
 * what browsers without container units fall back to.
 */
const NUMERAL_EM = 0.72;

export function figureSize(text: string, max: number, share = 75, min = 18): CSSProperties {
  const perCharacter = share / NUMERAL_EM / Math.max(text.length, 1);
  return { fontSize: `clamp(${min}px, ${perCharacter.toFixed(1)}cqw, ${max}px)` };
}
