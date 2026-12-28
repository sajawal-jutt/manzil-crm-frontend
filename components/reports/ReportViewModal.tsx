"use client";

import { Icon } from "@/components/ui/Icon";

type Cell = string | number | null;

const headingStyle = { fontVariationSettings: '"SOFT" 0, "WONK" 1' };

const isNumeric = (cell: Cell) => typeof cell === "number" || (typeof cell === "string" && /^-?\d+(\.\d+)?$/.test(cell));

/** Counts and amounts with thousands separators; everything else as it came. */
function showCell(cell: Cell) {
  if (cell == null || cell === "") return "—";
  return isNumeric(cell) ? Number(cell).toLocaleString("en-US", { maximumFractionDigits: 1 }) : String(cell);
}

export function ReportViewModal({
  name,
  range,
  columns,
  rows,
  isDownloading,
  onDownload,
  onClose,
}: {
  name: string;
  range: string;
  columns: string[];
  rows: Cell[][];
  isDownloading: boolean;
  onDownload: () => void;
  onClose: () => void;
}) {
  // A column lines up on the right when every value in it is a number.
  const numeric = columns.map((_, i) => rows.length > 0 && rows.every((row) => row[i] == null || isNumeric(row[i])));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col rounded-xl bg-sidebar shadow-lg"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="truncate font-serif text-2xl font-bold text-ink" style={headingStyle}>
              {name}
            </h2>
            <p className="text-xs text-muted">
              {range} · {rows.length} {rows.length === 1 ? "row" : "rows"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <button
              type="button"
              onClick={onDownload}
              disabled={isDownloading}
              className="flex h-9 items-center gap-[7px] rounded-[4px] border border-border bg-white px-4 text-xs text-primary transition-colors hover:bg-white/70 disabled:opacity-60"
            >
              <Icon name="download" className="size-4" />
              {isDownloading ? "Preparing…" : "Download CSV"}
            </button>
            <button type="button" onClick={onClose} aria-label="Close" className="text-muted transition-colors hover:text-ink">
              ✕
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-6">
          {rows.length === 0 ? (
            <p className="py-16 text-center text-xs text-placeholder">Nothing to show for these filters.</p>
          ) : (
            <table className="w-full border-collapse rounded-[4px] bg-white text-xs text-ink">
              <thead>
                <tr>
                  {columns.map((column, i) => (
                    <th
                      key={column}
                      scope="col"
                      className={`sticky top-0 whitespace-nowrap border-b border-border bg-white px-3 py-3 font-medium text-muted ${
                        numeric[i] ? "text-right" : "text-left"
                      }`}
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r} className="border-b border-border last:border-b-0 hover:bg-sidebar/60">
                    {row.map((cell, i) => (
                      <td
                        key={i}
                        className={`whitespace-nowrap px-3 py-2.5 ${numeric[i] ? "text-right tabular-nums" : "text-left"} ${
                          i === 0 ? "font-medium" : ""
                        }`}
                      >
                        {showCell(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
