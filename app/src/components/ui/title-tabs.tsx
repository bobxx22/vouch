import { clsx } from "clsx";

type TitleTabProps = {
  label: string;
  selected: boolean;
  onSelect: () => void;
  /** Font sizes for this place; the weights and colours are the component's. */
  className?: string;
};

/**
 * A tab that reads as part of a page title: the open one in the title weight, the others
 * light and grey, as in a two-weight headline. Use inside an element with `role="tablist"`.
 *
 * Light letters are narrower than medium ones, so choosing a tab would nudge its neighbours
 * sideways. An invisible copy in the heavier weight shares the grid cell with the label and
 * keeps every tab as wide as its widest state: nothing moves when the choice changes.
 */
export function TitleTab({ label, selected, onSelect, className }: TitleTabProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className={clsx(
        "display relative inline-grid rounded-sm text-left transition-colors duration-200",
        // The words are small targets: the touch area reaches above and below them.
        "after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']",
        selected ? "text-ink" : "text-faint hover:text-muted",
        className,
      )}
    >
      <span className="invisible col-start-1 row-start-1" aria-hidden>
        {label}
      </span>
      <span className={clsx("col-start-1 row-start-1", !selected && "font-light")}>{label}</span>
    </button>
  );
}
