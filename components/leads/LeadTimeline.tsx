"use client";

import type { FollowUp } from "@/lib/api";
import { PAYMENT_TASKS, optionLabel } from "@/lib/tasks";

const CALL_TYPES = ["call", "whatsapp", "follow_up", "contact_client"];
const MEETING_TYPES = ["meeting", "site_visit", "arrange_meeting", "meet_client"];

const OUTCOME_STYLES: Record<string, string> = {
  interested: "bg-stage-sold/10 text-stage-sold",
  received: "bg-stage-sold/10 text-stage-sold",
  not_interested: "bg-hot/10 text-hot",
  not_received: "bg-hot/10 text-hot",
  not_answered: "bg-badge-neutral text-muted",
  followed_up: "bg-stage-inquiry/10 text-stage-inquiry",
};

const formatDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} min`;

const MEETING_BADGES: Record<string, { label: string; className: string }> = {
  pending: { label: "Pending approval", className: "bg-warm/15 text-warm-ink" },
  approved: { label: "Approved", className: "bg-stage-sold/10 text-stage-sold" },
  rejected: { label: "Rejected", className: "bg-hot/10 text-hot" },
  returned: { label: "Returned", className: "bg-badge-neutral text-muted" },
};

function dotClass(type: string | null) {
  if (!type) return "bg-muted";
  if (type in PAYMENT_TASKS) return "bg-stage-booked";
  if (MEETING_TYPES.includes(type)) return "bg-stage-site-visit";
  return "bg-stage-inquiry";
}

/** For a finished task the due date holds when it was done, as the agent entered it. */
function at(task: FollowUp) {
  return new Date(`${task.due_date}T${task.due_time}`);
}

function formatAt(date: Date) {
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function daysSince(date: Date) {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function byLine(task: FollowUp) {
  return task.created_by ? `${task.created_by.first_name} ${task.created_by.last_name}` : null;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-white px-3 py-2">
      <p className="truncate text-[11px] uppercase tracking-[0.45px] text-muted">{label}</p>
      <p className="truncate text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <p className="text-xs font-bold uppercase tracking-[1px] text-muted">{children}</p>;
}

/** Everything that has happened on a lead, newest first, with what is still planned on top. */
export function LeadTimeline({
  tasks,
  isLoading,
  onMarkDone,
}: {
  tasks: FollowUp[];
  isLoading: boolean;
  /** Left out for someone who can't change tasks on this lead. */
  onMarkDone?: (task: FollowUp) => void;
}) {
  const done = tasks.filter((t) => t.completed).sort((a, b) => at(b).getTime() - at(a).getTime());
  const open = tasks.filter((t) => !t.completed).sort((a, b) => at(a).getTime() - at(b).getTime());
  const calls = done.filter((t) => t.task_type && CALL_TYPES.includes(t.task_type)).length;
  const meetings = done.filter((t) => t.task_type && MEETING_TYPES.includes(t.task_type)).length;

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-white/70" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Stat label="Tasks done" value={done.length} />
        <Stat label="Calls" value={calls} />
        <Stat label="Meetings" value={meetings} />
        <Stat label="Last contact" value={done[0] ? daysSince(at(done[0])) : "Never"} />
      </div>

      {open.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Planned</SectionLabel>
          {open.map((task) => (
            <div
              key={task.id}
              className={`flex items-start justify-between gap-3 rounded-xl border bg-white px-3 py-2.5 ${
                task.overdue ? "border-hot/40" : "border-border"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                  {task.task_type ? optionLabel(task.task_type) : task.text}
                </p>
                <p className={`text-xs ${task.overdue ? "text-hot" : "text-muted"}`}>
                  Due {formatAt(at(task))}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {task.overdue && (
                  <span className="rounded-full bg-hot/10 px-2 py-0.5 text-[11px] font-bold text-hot">Overdue</span>
                )}
                {onMarkDone && (
                  <button
                    type="button"
                    onClick={() => onMarkDone(task)}
                    className="rounded-lg border border-border px-2 py-0.5 text-xs font-semibold text-ink transition-colors hover:bg-dash-bg"
                  >
                    Mark done
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <SectionLabel>History</SectionLabel>
        {done.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-placeholder">
            No tasks on this lead yet. The first one you add shows up here.
          </p>
        ) : (
          <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
            {done.map((task) => (
              <li key={task.id} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-sidebar ${dotClass(task.task_type)}`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {task.task_type ? optionLabel(task.task_type) : "Note"}
                  </p>
                  {task.sub_task && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        OUTCOME_STYLES[task.sub_task] ?? "bg-badge-neutral text-muted"
                      }`}
                    >
                      {optionLabel(task.sub_task)}
                    </span>
                  )}
                  {task.meeting_status && MEETING_BADGES[task.meeting_status] && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${MEETING_BADGES[task.meeting_status].className}`}
                    >
                      {MEETING_BADGES[task.meeting_status].label}
                    </span>
                  )}
                </div>
                {task.text && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{task.text}</p>}
                {task.task_type === "call" && task.call_duration_sec != null && (
                  <p className="mt-1 text-xs font-semibold text-ink">
                    {task.call_duration_sec === 0 ? "Not answered" : `Call lasted ${formatDuration(task.call_duration_sec)}`}
                  </p>
                )}
                {task.call_screenshot_url && (
                  <a
                    href={task.call_screenshot_url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open the call screenshot"
                    className="mt-2 block w-fit"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable assets */}
                    <img
                      src={task.call_screenshot_url}
                      alt="Call screenshot"
                      className="h-20 w-28 rounded-lg border border-border object-cover"
                    />
                  </a>
                )}
                {task.meeting_photo_url && (
                  <a
                    href={task.meeting_photo_url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open the meeting photo"
                    className="mt-2 block w-fit"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable assets */}
                    <img
                      src={task.meeting_photo_url}
                      alt="Meeting photo"
                      className="h-20 w-28 rounded-lg border border-border object-cover"
                    />
                  </a>
                )}
                <p className="mt-1 text-xs text-muted">
                  {formatAt(at(task))}
                  {byLine(task) && ` · ${byLine(task)}`}
                  {` · TSK-${task.task_no}`}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
