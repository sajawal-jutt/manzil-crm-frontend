"use client";

import { useState, type SubmitEvent } from "react";
import { getSessionUser, rejectCommissionShare, setCommissionShare, type Lead } from "@/lib/api";
import { useCan } from "@/lib/session";

const fullName = (person: { first_name: string; last_name: string }) => `${person.first_name} ${person.last_name}`.trim();

const PRESETS = [50, 60, 70];

/**
 * A lead opened on another agent's client: the client's owner sets their percentage of the
 * commission and the lead's agent gets the rest. The agent can dispute the split.
 */
export function CommissionShare({
  lead,
  onSaved,
  onDispute,
}: {
  lead: Lead;
  onSaved: () => void;
  onDispute: () => void;
}) {
  const canAssign = useCan("leads.assign");
  const me = getSessionUser()?.id;
  const [draft, setDraft] = useState(lead.owner_share_pct == null ? "" : String(lead.owner_share_pct));
  const [isSaving, setIsSaving] = useState(false);
  const [isConfirmingReject, setIsConfirmingReject] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!lead.client_owner) {
    return lead.share_rejected_at && lead.rejected_agent ? (
      <RejectedShare lead={lead} agent={lead.rejected_agent} me={me} onDispute={onDispute} />
    ) : null;
  }

  const owner = lead.client_owner;
  const agentName = lead.assigned_to ? fullName(lead.assigned_to) : "The lead's agent";
  const canSet = me === owner.id || canAssign;
  const isAgent = me != null && me === lead.assigned_to?.id;
  const pct = lead.owner_share_pct;
  const draftPct = draft === "" ? null : Number(draft);
  const isValid = draftPct != null && Number.isInteger(draftPct) && draftPct >= 0 && draftPct <= 100;

  async function handleReject() {
    setError(null);
    setIsSaving(true);
    try {
      await rejectCommissionShare(lead.id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reject the sharing.");
      setIsSaving(false);
    }
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isValid) {
      setError("Enter a whole number from 0 to 100.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await setCommissionShare(lead.id, draftPct);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the share.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-white px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Commission share</h3>
        {pct == null ? (
          <span className="rounded-full bg-warm/15 px-2 py-0.5 text-[11px] font-bold text-warm-ink">Share pending</span>
        ) : (
          <span className="rounded-full bg-stage-sold/10 px-2 py-0.5 text-[11px] font-bold text-stage-sold">Share set</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="min-w-0 rounded-lg bg-dash-bg/60 px-3 py-2">
          <p className="text-[11px] text-muted">Client owner</p>
          <p className="truncate font-bold text-ink">{fullName(owner)}</p>
          <p className="text-lg font-bold text-ink tabular-nums">{pct == null ? "—" : `${pct}%`}</p>
        </div>
        <div className="min-w-0 rounded-lg bg-dash-bg/60 px-3 py-2">
          <p className="text-[11px] text-muted">Lead agent</p>
          <p className="truncate font-bold text-ink">{agentName}</p>
          <p className="text-lg font-bold text-ink tabular-nums">{pct == null ? "—" : `${100 - pct}%`}</p>
        </div>
      </div>

      {canSet ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          <label htmlFor="owner-share" className="text-xs text-muted">
            {me === owner.id ? "Your share" : `${fullName(owner)}'s share`} (%)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="owner-share"
              type="number"
              min={0}
              max={100}
              step={1}
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. 50"
              className="w-24 rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink placeholder:text-placeholder focus:outline-none"
            />
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDraft(String(preset))}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  draftPct === preset ? "border-ink bg-ink text-white" : "border-border bg-white text-ink hover:bg-dash-bg"
                }`}
              >
                {preset}/{100 - preset}
              </button>
            ))}
            <button
              type="submit"
              disabled={isSaving || !isValid || draftPct === pct}
              className="ml-auto rounded-xl bg-ink px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSaving ? "Saving…" : "Save share"}
            </button>
          </div>
          {isValid && <p className="text-xs text-muted">{agentName} gets {100 - draftPct}%.</p>}
          {error && <p className="text-xs text-hot">{error}</p>}
          {lead.stage !== "sold" &&
            (isConfirmingReject ? (
              <div role="alert" className="flex flex-col gap-3 rounded-lg border border-hot/30 bg-hot/5 px-3 py-3">
                <p className="text-sm text-ink">
                  Reject sharing with {agentName}? The lead comes back to {fullName(owner)}, and {agentName} is told.
                </p>
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsConfirmingReject(false)}
                    disabled={isSaving}
                    className="text-sm font-medium text-muted transition-colors hover:text-ink"
                  >
                    Keep sharing
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReject()}
                    disabled={isSaving}
                    className="rounded-xl bg-hot px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-hot/90 disabled:opacity-60"
                  >
                    {isSaving ? "Rejecting…" : "Yes, reject"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsConfirmingReject(true)}
                disabled={isSaving}
                className="self-start text-xs font-bold text-hot hover:underline disabled:opacity-60"
              >
                Reject sharing and take the lead back
              </button>
            ))}
        </form>
      ) : (
        <p className="text-xs text-muted">
          {pct == null
            ? `${fullName(owner)} owns this client and will set how the commission is shared.`
            : `Set by ${fullName(owner)}.`}
        </p>
      )}

      {isAgent && !canSet && (
        <button type="button" onClick={onDispute} className="self-start text-xs font-bold text-hot hover:underline">
          Disagree? Raise a dispute
        </button>
      )}
    </section>
  );
}

/** After the owner rejected: the lead is theirs again, and the agent who lost it may dispute that. */
function RejectedShare({
  lead,
  agent,
  me,
  onDispute,
}: {
  lead: Lead;
  agent: { id: number; first_name: string; last_name: string };
  me: number | undefined;
  onDispute: () => void;
}) {
  const ownerName = lead.assigned_to ? fullName(lead.assigned_to) : "The client's owner";
  const isAgent = me === agent.id;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-border bg-white px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">Commission share</h3>
        <span className="rounded-full bg-hot/10 px-2 py-0.5 text-[11px] font-bold text-hot">Sharing rejected</span>
      </div>
      <p className="text-sm text-ink">
        {isAgent
          ? `${ownerName} rejected sharing this lead with you, so it is back with them.`
          : `${ownerName} rejected sharing with ${fullName(agent)} and took the lead back.`}
      </p>
      {isAgent && (
        <button type="button" onClick={onDispute} className="self-start text-xs font-bold text-hot hover:underline">
          Think this is unfair? Raise a dispute
        </button>
      )}
    </section>
  );
}
