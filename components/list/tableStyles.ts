export const tableClass = "w-full table-fixed text-left";

export const headRowClass = "h-11 border-b border-border text-xs font-medium text-muted";

export const headCellClass = "pr-3 font-normal";

export const rowClass = "h-16 border-b border-border text-[13px] leading-[1.4] text-ink transition-colors hover:bg-white/70";

// Without a colour, for sub-text that switches colour: adding text-hot to subTextClass loses to text-muted.
export const subTextBaseClass = "mt-0.5 truncate text-xs";

export const subTextClass = `${subTextBaseClass} text-muted`;

export const checkboxClass =
  "block size-4 cursor-pointer appearance-none rounded-[2px] border border-muted checked:border-primary checked:bg-primary";
