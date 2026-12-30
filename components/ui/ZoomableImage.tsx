"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

/** An image that opens full size in a popup over the page, including over another modal. */
export function ZoomableImage({
  src,
  title,
  className,
  buttonClassName = "block w-fit",
}: {
  src: string;
  title: string;
  className: string;
  buttonClassName?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`Open ${title.toLowerCase()}`}
        className={`cursor-zoom-in ${buttonClassName}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable assets */}
        <img src={src} alt={title} className={className} />
      </button>
      {isOpen &&
        // In the body, so a modal's overflow can't clip it and Escape closes it before that modal.
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
            }}
          >
            <div
              className="flex max-h-[calc(100dvh-2rem)] max-w-full flex-col overflow-hidden rounded-xl bg-sidebar shadow-lg"
              role="dialog"
              aria-modal="true"
              aria-label={title}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between gap-6 border-b border-border px-4 py-3">
                <p className="text-sm font-bold text-ink">{title}</p>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  className="text-muted transition-colors hover:text-ink"
                >
                  ✕
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable assets */}
              <img src={src} alt={title} className="min-h-0 max-w-full object-contain" />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
