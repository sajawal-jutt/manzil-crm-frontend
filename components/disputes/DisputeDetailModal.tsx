"use client";

import { useEffect, useState, type ReactNode } from "react";
import { StatusBadge } from "@/components/list/StatusBadge";
import { getLead, setDisputeStatus, type DisputeStatus, type Lead, type SalesDispute } from "@/lib/api";
import { DISPUTE_CATEGORIES, DISPUTE_STATUSES, disputeCode, resolutionNote } from "@/lib/disputes";
import { formatDay } from "@/lib/time";

const headingStyle = { fontVariationSettings: '"SOFT" 0, "WONK" 1' };

const fullName = (person: { first_name: string; last_name: string } | null) =>
  person ? `${person.first_name} ${person.last_name}`.trim() : "—";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  );
}

/** The commission split on the disputed lead, for whoever reviews a commission case. */
function ShareSummary({ lead }: { lead: Lead }) {
  if (lead.client_owner) {
    const pct = lead.owner_share_pct;
    return (
      <p className="text-sm text-ink">
        {fullName(lead.client_owner)} (client owner) {pct == null ? "has not set a share yet" : `${pct}%`}
        {pct != null && ` · ${fullName(lead.assigned_to)} (lead agent) ${100 - pct}%`}
      </p>
    );
  }
  if (lead.share_rejected_at) {
    return (
      <p className="text-sm text-ink">
        {fullName(lead.assigned_to)} rejected sharing with {fullName(lead.rejected_agent)} on{" "}
        {formatDay(lead.share_rejected_at)} and took the lead back.
      </p>
    );
  }
  return <p className="text-sm text-muted">This lead&apos;s commission isn&apos;t shared.</p>;
}

/** Everything about one case, and moving it along for whoever reviews it. */
export function DisputeDetailModal({
  dispute,
  canReview,
  onClose,
  onChanged,
  onOpenLead,
}: {
  dispute: SalesDispute;
  canReview: boolean;
  onClose: () => void;
  onChanged: () => void;
  onOpenLead: (leadId: string) => void;
}) {
  const [status, setStatus] = useState<DisputeStatus>(dispute.status);
  const [lead, setLead] = useState<Lead | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getLead(dispute.lead.id)
      .then((fresh) => !cancelled && setLead(fresh))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dispute.lead.id]);

  async function changeStatus(next: DisputeStatus) {
    setError(null);
    setIsSaving(true);
    try {
      await setDisputeStatus(dispute.id, next);
      setStatus(next);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update this case.");
    } finally {
      setIsSaving(false);
    }
  }

  const current = DISPUTE_STATUSES.find((entry) => entry.id === status);
  const category = DISPUTE_CATEGORIES.find((entry) => entry.id === dispute.category)?.name ?? dispute.category;
  const note = resolutionNote({ ...dispute, status });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-sidebar shadow-lg"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-2xl font-bold text-ink" style={headingStyle}>
                {disputeCode(dispute)}
              </h2>
              <StatusBadge tone={current?.tone}>{current?.label ?? status}</StatusBadge>
            </div>
            <p className="mt-1 text-sm text-ink">{dispute.subject}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 text-muted transition-colors hover:text-ink">
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 py-5 sm:px-6">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Row label="Category">{category}</Row>
            <Row label="Lead">
              <button
                type="button"
                onClick={() => onOpenLead(dispute.lead.id)}
                className="text-left text-primary hover:underline"
              >
                #{dispute.lead.lead_no} · {dispute.lead.client_name}
              </button>
            </Row>
            <Row label="Project">{dispute.lead.project?.name ?? "—"}</Row>
            <Row label="Raised by">
              {fullName(dispute.raised_by)} · {formatDay(dispute.created_at)}
            </Row>
            <Row label="Review owner">{fullName(dispute.review_owner)}</Row>
            <Row label="Resolution due">
              {status === "resolved" && dispute.resolved_at
                ? formatDay(dispute.resolved_at)
                : dispute.resolution_due
                  ? formatDay(`${dispute.resolution_due}T00:00:00`)
                  : "—"}
              <span className={`ml-1 text-xs ${note.endsWith("overdue") ? "text-hot" : "text-muted"}`}>· {note}</span>
            </Row>
          </dl>

          {dispute.category === "commission_attribution" && (
            <section className="flex flex-col gap-1.5 rounded-xl border border-border bg-white px-4 py-3">
              <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Commission share on this lead</h3>
              {lead ? <ShareSummary lead={lead} /> : <p className="text-sm text-muted">Loading…</p>}
            </section>
          )}

          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Description</h3>
            <p className="whitespace-pre-line text-sm text-ink">{dispute.description || "No description given."}</p>
          </section>

          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Requested resolution</h3>
            <p className="whitespace-pre-line text-sm text-ink">{dispute.requested_resolution || "None given."}</p>
          </section>

          {canReview && (
            <section className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Move this case</h3>
              <div className="flex flex-wrap gap-2">
                {DISPUTE_STATUSES.filter((entry) => entry.id !== status).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => void changeStatus(entry.id)}
                    disabled={isSaving}
                    className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
                      entry.id === "resolved"
                        ? "bg-ink text-white hover:bg-ink/90"
                        : "border border-border bg-white text-ink hover:bg-dash-bg"
                    }`}
                  >
                    {entry.id === "resolved" ? "Mark resolved" : entry.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {error && <p className="text-sm text-hot">{error}</p>}
        </div>
      </div>
    </div>
  );
}
