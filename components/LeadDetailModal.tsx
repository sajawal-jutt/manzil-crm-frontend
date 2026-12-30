"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Select, type SelectOption } from "@/components/ui/Select";
import { PhoneIcon, TrashIcon } from "@/components/icons/DashboardIcons";
import { ListPropertyModal } from "@/components/inventory/ListPropertyModal";
import { LeadTimeline } from "@/components/leads/LeadTimeline";
import { StagePill } from "@/components/leads/StagePill";
import { TaskForm } from "@/components/leads/TaskForm";
import { CommissionShare } from "@/components/leads/CommissionShare";
import { NewDisputeModal } from "@/components/disputes/NewDisputeModal";
import {
  deleteLead,
  getAgents,
  getSessionUser,
  getCategories,
  getInterests,
  getLead,
  setFollowUpCompleted,
  updateLead,
  getFollowUps,
  getMediaLinks,
  revokeMediaLink,
  type FollowUp,
  type MediaLink,
  type Lead,
  type LeadTemperature,
} from "@/lib/api";
import { UNIT_STATUSES } from "@/lib/inventory";
import { formatLakhCrore } from "@/lib/money";
import { reaches, useCan, useScope } from "@/lib/session";
import { PaymentError } from "@/components/leads/PaymentError";

const TEMP_STYLES: Record<LeadTemperature, string> = {
  HOT: "border-hot text-hot",
  WARM: "border-warm text-warm-ink",
  COLD: "border-cold text-cold",
};

const inputClass =
  "w-full min-w-0 rounded-xl border border-border bg-white px-4 py-2 text-sm text-ink placeholder:text-placeholder focus:outline-none";

function formatBudget(budget: number | null) {
  if (budget == null) return "Not set";
  return `PKR ${budget.toLocaleString()}`;
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function PhotoLinkStatus({ link, onRevoke }: { link: MediaLink | undefined; onRevoke?: (id: string) => void }) {
  if (!link) return null;
  const live = !link.revoked_at && new Date(link.expires_at) > new Date();
  const opened = link.open_count ? `opened ${link.open_count}×` : "not opened yet";
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
      <span>Photo link sent {shortDate(link.created_at)} · {opened} · {link.revoked_at ? "turned off" : live ? `works until ${shortDate(link.expires_at)}` : "expired"}</span>
      {live && onRevoke && (
        <button type="button" onClick={() => onRevoke(link.id)} className="font-bold text-hot hover:underline">
          Turn off
        </button>
      )}
    </p>
  );
}

function ChatbotMatches({
  leadId,
  matches,
  canEdit,
}: {
  leadId: string;
  matches: NonNullable<Lead["chatbot_matches"]>;
  canEdit: boolean;
}) {
  const shownOn = shortDate(matches.shown_at);
  const [links, setLinks] = useState<MediaLink[]>([]);

  useEffect(() => {
    let cancelled = false;
    getMediaLinks(leadId).then((list) => !cancelled && setLinks(list)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [leadId]);

  async function revoke(id: string) {
    if (!window.confirm("Turn off this link? The client won't be able to open it any more.")) return;
    try {
      await revokeMediaLink(id);
      setLinks(await getMediaLinks(leadId));
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Couldn't turn off the link.");
    }
  }

  // Newest first from the API, so find() gives each unit's latest link.
  const latestLink = (unitId: string) => links.find((link) => link.unit_id === unitId);
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.6px] text-muted">Options shown by chatbot</p>
        <p className="shrink-0 text-xs text-muted">{shownOn}</p>
      </div>
      {matches.total === 0 ? (
        <p className="text-sm text-placeholder">Nothing in the inventory matched — the client was told the team will get in touch.</p>
      ) : (
        <>
          {matches.portions_instead && (
            <p className="text-xs text-muted">No full house matched, so the client was offered portions instead.</p>
          )}
          <ul className="flex flex-col gap-2">
            {matches.units.map((unit) => (
              <li key={unit.unit_id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-bold text-ink">
                    {unit.project} · {unit.unit_number}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {[unit.unit_type, unit.beds ? `${unit.beds} bed` : null].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <PhotoLinkStatus link={latestLink(unit.unit_id)} onRevoke={canEdit ? revoke : undefined} />
                </div>
                <p className="shrink-0 font-bold text-ink">{formatLakhCrore(unit.price)}</p>
              </li>
            ))}
          </ul>
          {matches.total > matches.units.length && (
            <p className="text-xs text-muted">
              {matches.total} units matched; the {matches.units.length} cheapest were sent.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function unitStatusLabel(status: string) {
  return UNIT_STATUSES.find((s) => s.id === status)?.label ?? status;
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

function PaneTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-bold uppercase tracking-[1px] text-muted">{children}</h3>;
}

type LeadDetailModalProps = {
  lead: Lead | null;
  onClose: () => void;
  onChanged: () => void;
};

/** Everything about one lead in one place: its details, all the work done on it, and the next task to log. */
export function LeadDetailModal({ lead, onClose, onChanged }: LeadDetailModalProps) {
  const mayAssign = useCan("leads.assign");
  const canDelete = useCan("leads.delete");
  const editScope = useScope("leads.edit");
  const [currentLead, setCurrentLead] = useState(lead);

  const [draftInterestId, setDraftInterestId] = useState(lead?.interest_id ?? "");
  const [draftCategoryId, setDraftCategoryId] = useState(lead?.category_id ?? "");
  const [draftAssignedTo, setDraftAssignedTo] = useState(lead?.assigned_to ? String(lead.assigned_to.id) : "");

  const [interests, setInterests] = useState<SelectOption[]>([]);
  const [categories, setCategories] = useState<SelectOption[]>([]);
  const [agents, setAgents] = useState<SelectOption[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isListing, setIsListing] = useState(false);
  const [isDisputing, setIsDisputing] = useState(false);
  // Bumped after each logged task so the form starts fresh from the updated lead.
  const [formKey, setFormKey] = useState(0);

  // Only for leads.assign: these lists feed the edit dropdowns. Names for display come nested
  // on the lead itself, so nobody else fetches them.
  useEffect(() => {
    if (!lead || !mayAssign) return;
    Promise.all([getInterests(), getCategories(), getAgents()])
      .then(([interestList, categoryList, agentList]) => {
        setInterests(interestList);
        setCategories(categoryList);
        setAgents(agentList.map((a) => ({ id: String(a.id), name: `${a.first_name} ${a.last_name}` })));
      })
      .catch(() => {});
  }, [lead, mayAssign]);

  useEffect(() => {
    if (!lead) return;
    let cancelled = false;
    getFollowUps({ lead_id: lead.id })
      .then((list) => !cancelled && setFollowUps(list))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Failed to load tasks."))
      .finally(() => !cancelled && setIsLoadingTasks(false));
    return () => {
      cancelled = true;
    };
  }, [lead]);

  if (!currentLead) return null;

  const canAddTask = reaches(editScope, currentLead.assigned_to?.id, getSessionUser()?.id);
  const canAssign = mayAssign && canAddTask;
  const isDirty =
    draftInterestId !== (currentLead.interest_id ?? "") ||
    draftCategoryId !== (currentLead.category_id ?? "") ||
    draftAssignedTo !== (currentLead.assigned_to ? String(currentLead.assigned_to.id) : "");

  function adopt(fresh: Lead) {
    setCurrentLead(fresh);
    setDraftInterestId(fresh.interest_id ?? "");
    setDraftCategoryId(fresh.category_id ?? "");
    setDraftAssignedTo(fresh.assigned_to ? String(fresh.assigned_to.id) : "");
  }

  async function refresh(leadId: string) {
    const [fresh, list] = await Promise.all([
      getLead(leadId).catch(() => null),
      getFollowUps({ lead_id: leadId }).catch(() => null),
    ]);
    if (fresh) adopt(fresh);
    if (list) setFollowUps(list);
  }

  async function handleSave() {
    if (!currentLead) return;
    setIsSaving(true);
    setError(null);
    try {
      adopt(
        await updateLead(currentLead.id, {
          interest_id: draftInterestId || undefined,
          category_id: draftCategoryId || undefined,
          assigned_to_id: draftAssignedTo ? Number(draftAssignedTo) : undefined,
        }),
      );
      onChanged();
      setNotice("Lead details saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTaskSaved() {
    if (!currentLead) return;
    onChanged();
    setNotice("Task saved. It is now at the top of the history.");
    await refresh(currentLead.id);
    setFormKey((key) => key + 1);
  }

  async function handleShareSaved() {
    if (!currentLead) return;
    onChanged();
    setNotice("Commission share saved.");
    await refresh(currentLead.id);
  }

  async function handleListed() {
    if (!currentLead) return;
    setIsListing(false);
    onChanged();
    await refresh(currentLead.id);
  }

  async function handleMarkDone(followUp: FollowUp) {
    setFollowUps((prev) => prev.map((f) => (f.id === followUp.id ? { ...f, completed: true, overdue: false } : f)));
    try {
      await setFollowUpCompleted(followUp.id, true);
      onChanged();
    } catch (err) {
      setFollowUps((prev) => prev.map((f) => (f.id === followUp.id ? followUp : f)));
      setError(err instanceof Error ? err.message : "Failed to update the task.");
    }
  }

  async function handleDelete() {
    if (!currentLead) return;
    if (!window.confirm(`Delete lead #${currentLead.lead_no} for ${currentLead.client_name}?`)) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteLead(currentLead.id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete lead.");
      setIsDeleting(false);
    }
  }

  const assignedName = currentLead.assigned_to
    ? `${currentLead.assigned_to.first_name} ${currentLead.assigned_to.last_name}`
    : "Unassigned";
  const isOpen = currentLead.stage !== "sold" && currentLead.stage !== "lost";

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-sidebar shadow-lg lg:h-[calc(100dvh-2rem)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-detail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="lead-detail-title"
                className="truncate font-serif text-2xl font-bold text-ink"
                style={{ fontVariationSettings: '"SOFT" 0, "WONK" 1' }}
              >
                {currentLead.client_name}
              </h2>
              <span className="text-sm text-stage-inquiry">#{currentLead.lead_no}</span>
              <StagePill stage={currentLead.stage} />
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${TEMP_STYLES[currentLead.temperature]}`}>
                {currentLead.temperature.charAt(0) + currentLead.temperature.slice(1).toLowerCase()}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <PhoneIcon className="size-3" />
                {currentLead.client_number}
              </span>
              {(currentLead.city || currentLead.area) && (
                <>
                  <span>·</span>
                  <span>{[currentLead.area, currentLead.city].filter(Boolean).join(", ")}</span>
                </>
              )}
              <span>·</span>
              <span>{assignedName}</span>
              <span>·</span>
              <span>Budget {formatBudget(currentLead.budget)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 text-muted transition-colors hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* Below lg the two halves stack and scroll together; from lg each scrolls on its own. */}
        <div
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden ${
            canAddTask ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "lg:grid-cols-1"
          }`}
        >
          <aside
            className={`flex flex-col gap-6 bg-dash-bg/40 px-4 py-5 sm:px-6 lg:overflow-y-auto ${
              canAddTask ? "border-b border-border lg:border-b-0 lg:border-r" : ""
            }`}
          >
            {(currentLead.client_owner || currentLead.share_rejected_at) && (
              <CommissionShare
                key={currentLead.owner_share_pct ?? "pending"}
                lead={currentLead}
                onSaved={() => void handleShareSaved()}
                onDispute={() => setIsDisputing(true)}
              />
            )}

            <section className="flex flex-col gap-3">
              <PaneTitle>Activity on this lead</PaneTitle>
              <LeadTimeline
                tasks={followUps}
                isLoading={isLoadingTasks}
                onMarkDone={canAddTask ? (task) => void handleMarkDone(task) : undefined}
              />
            </section>

            <section className="flex flex-col gap-4 border-t border-border pt-5">
              <PaneTitle>Lead details</PaneTitle>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Interest" htmlFor="interest">
                  {canAssign ? (
                    <Select id="interest" value={draftInterestId} onChange={setDraftInterestId} options={interests} placeholder="Select interest" />
                  ) : (
                    <p className={inputClass}>{currentLead.interest?.name ?? "—"}</p>
                  )}
                </Field>
                <Field label="Category" htmlFor="category">
                  {canAssign ? (
                    <Select id="category" value={draftCategoryId} onChange={setDraftCategoryId} options={categories} placeholder="Select category" />
                  ) : (
                    <p className={inputClass}>{currentLead.category?.name ?? "—"}</p>
                  )}
                </Field>
                <Field label="Property type" htmlFor="property-type">
                  <p id="property-type" className={inputClass}>
                    {draftCategoryId === (currentLead.category_id ?? "") ? currentLead.property_type ?? "—" : "—"}
                  </p>
                </Field>
                <Field label="Project" htmlFor="project">
                  <p id="project" className={inputClass}>
                    {currentLead.project?.name ?? "—"}
                    {currentLead.unit && (
                      <span className="text-muted"> · {currentLead.unit.unit_number} ({unitStatusLabel(currentLead.unit.status)})</span>
                    )}
                  </p>
                </Field>
                <Field label="Assigned to" htmlFor="assigned-to">
                  {canAssign ? (
                    <Select id="assigned-to" value={draftAssignedTo} onChange={setDraftAssignedTo} options={agents} placeholder="Unassigned" />
                  ) : (
                    <p className={inputClass}>{assignedName}</p>
                  )}
                </Field>
              </div>

              {canAssign && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!isDirty || isSaving}
                    className="whitespace-nowrap rounded-xl border border-border bg-white px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-dash-bg disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSaving ? "Saving…" : "Save details"}
                  </button>
                </div>
              )}

              {isOpen && canAddTask && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white/60 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
                      {currentLead.stage === "listed" ? "Property listed for sale" : "Client wants to sell?"}
                    </p>
                    <p className="text-xs text-muted">
                      {currentLead.stage === "listed"
                        ? "Their property is in Resale inventory. Add another if they have more."
                        : "Add their property to Resale inventory. This lead then closes as Listed."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsListing(true)}
                    className="shrink-0 rounded-xl border border-border bg-white px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-dash-bg"
                  >
                    {currentLead.stage === "listed" ? "+ List another" : "List property"}
                  </button>
                </div>
              )}

              {currentLead.chatbot_matches && <ChatbotMatches leadId={currentLead.id} matches={currentLead.chatbot_matches} canEdit={canAddTask} />}

              {canDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="flex items-center gap-2 self-start text-sm font-medium text-hot transition-colors hover:text-hot disabled:opacity-60"
                >
                  <TrashIcon className="size-3.5" />
                  {isDeleting ? "Deleting…" : "Delete lead"}
                </button>
              )}
            </section>
          </aside>

          {canAddTask && (
            <div className="flex flex-col lg:overflow-y-auto">
              <div className="flex flex-col gap-3 px-4 pt-5 sm:px-6">
                <PaneTitle>Add task</PaneTitle>
                {notice && (
                  <p role="status" className="rounded-lg bg-stage-sold/10 px-4 py-3 text-sm text-stage-sold">
                    {notice}
                  </p>
                )}
                <PaymentError error={error} customerId={currentLead.customer_id} />
              </div>
              {!isLoadingTasks && (
                <TaskForm
                  key={formKey}
                  lead={currentLead}
                  history={followUps}
                  onClose={onClose}
                  onSaved={() => void handleTaskSaved()}
                />
              )}
            </div>
          )}
        </div>

        {!canAddTask && (error || notice) && (
          <div className="shrink-0 border-t border-border px-4 py-3 sm:px-6">
            {notice && <p role="status" className="text-sm text-stage-sold">{notice}</p>}
            <PaymentError error={error} customerId={currentLead.customer_id} />
          </div>
        )}
      </div>
    </div>
    {isDisputing && (
      <NewDisputeModal
        preset={{
          leadId: currentLead.id,
          leadLabel: `#${currentLead.lead_no} · ${currentLead.client_name}`,
          category: "commission_attribution",
          subject: `Commission share on lead #${currentLead.lead_no}`,
        }}
        onClose={() => setIsDisputing(false)}
        onCreated={() => setNotice("Dispute raised. A reviewer will look at the share.")}
      />
    )}
    {isListing && (
      <ListPropertyModal lead={currentLead} onClose={() => setIsListing(false)} onListed={() => void handleListed()} />
    )}
    </>
  );
}
