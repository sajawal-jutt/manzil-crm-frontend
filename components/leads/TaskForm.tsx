"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type SubmitEvent } from "react";
import { Select, type SelectOption } from "@/components/ui/Select";
import {
  getPartnerProjects,
  getUnits,
  getWeekLoad,
  logTask,
  uploadCallScreenshot,
  uploadMeetingPhoto,
  type FollowUp,
  type Lead,
  type LeadTemperature,
  type Unit,
} from "@/lib/api";
import { readCallDuration } from "@/lib/call-duration";
import { UNIT_STATUSES } from "@/lib/inventory";
import { leadStageLabel, needsPayment, pickableLeadStages } from "@/lib/leads";
import { StagePaymentFields, emptyStagePayment, toStagePayment, type StagePaymentDraft } from "@/components/leads/StagePayment";
import {
  NEXT_TASKS,
  PAYMENT_SUB_TASKS,
  PAYMENT_TASKS,
  SUB_TASKS,
  SUGGESTED_COMMENTS,
  TASK_TYPES,
  TERMINAL_NEXT_TASKS,
} from "@/lib/tasks";
import { PaymentError } from "@/components/leads/PaymentError";
import { useCan } from "@/lib/session";

const inputClass =
  "w-full rounded-xl border border-border bg-white px-4 py-2 text-sm text-ink placeholder:text-placeholder focus:outline-none";

const TEMP_STYLES: Record<LeadTemperature, string> = {
  HOT: "border-hot text-hot",
  WARM: "border-warm text-warm-ink",
  COLD: "border-cold text-cold",
};

const NO_PROJECT: SelectOption = { id: "", name: "No project" };
const NO_UNIT: SelectOption = { id: "", name: "No unit" };

function unitStatusLabel(status: string) {
  return UNIT_STATUSES.find((s) => s.id === status)?.label ?? status;
}

function toDateInput(date: Date) {
  return date.toLocaleDateString("en-CA");
}

function toTimeInput(date: Date) {
  return date.toTimeString().slice(0, 5);
}

function loadClass(count: number) {
  if (count === 0) return "text-muted";
  if (count <= 3) return "text-stage-sold";
  return count <= 6 ? "text-warm-ink" : "text-hot";
}

function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm text-muted">
        {label}
        {required && <span className="text-hot"> *</span>}
      </label>
      {children}
    </div>
  );
}

/** Logging one of these needs a photo, which a manager approves before the meeting counts. */
const PHOTO_TASKS = ["meeting", "site_visit"];
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

function MeetingPhotoField({
  photo,
  onChange,
  addLabel = "+ Add photo",
}: {
  photo: File | null;
  onChange: (file: File | null) => void;
  addLabel?: string;
}) {
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="flex items-center gap-3">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file
        <img src={preview} alt="Preview of the chosen image" className="size-10 shrink-0 rounded-lg border border-border object-cover" />
      )}
      <label className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-white px-4 py-2 text-sm text-ink transition-colors hover:bg-dash-bg">
        <span className="truncate">{photo ? photo.name : addLabel}</span>
        {photo && <span className="shrink-0 text-xs text-muted">Change</span>}
        <input
          type="file"
          accept={PHOTO_ACCEPT}
          className="sr-only"
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
      </label>
    </div>
  );
}

/** How reading the duration off the call screenshot went. */
type DurationRead = "reading" | "found" | "unanswered" | "failed";

const DURATION_NOTES: Record<DurationRead, { text: string; className: string }> = {
  reading: { text: "Reading the call duration from the screenshot...", className: "text-muted" },
  found: { text: "Read from the latest call in the screenshot. Correct it if it's wrong.", className: "text-muted" },
  unanswered: {
    text: "The latest call in this screenshot lasted 0 seconds. Add a screenshot of the latest call, or set the sub-task to Not answered.",
    className: "text-hot",
  },
  failed: { text: "We couldn't read the call duration from this screenshot. Please enter it yourself.", className: "text-hot" },
};

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="border-b border-border pb-2 text-xs font-bold uppercase tracking-[1px] text-muted">
      {children}
    </h3>
  );
}

/** Logs the task just done on a lead and schedules the next one. */
export function TaskForm({
  lead,
  history,
  onClose,
  onSaved,
}: {
  lead: Lead;
  history: FollowUp[];
  onClose: () => void;
  onSaved: () => void;
}) {
  // A payment that was scheduled last time is most likely what's being logged now.
  const planned = history.find((f) => !f.completed)?.task_type;
  const plannedPayment = planned && planned in PAYMENT_TASKS ? planned : null;

  // Captured once so the defaults and the 7-day strip don't shift while the form is open.
  const [now] = useState(() => new Date());
  const today = toDateInput(now);

  const [taskType, setTaskType] = useState(plannedPayment ?? "call");
  const [subTask, setSubTask] = useState(plannedPayment ? "received" : "followed_up");
  const [completedDate, setCompletedDate] = useState(today);
  const [completedTime, setCompletedTime] = useState(() => toTimeInput(now));
  const [comment, setComment] = useState("");

  const [nextTask, setNextTask] = useState("");
  const [deadlineDate, setDeadlineDate] = useState(() => toDateInput(new Date(now.getTime() + 86_400_000)));
  const [deadlineTime, setDeadlineTime] = useState(() => toTimeInput(now));
  const [projectId, setProjectId] = useState(lead.project_id ?? "");
  const [unitId, setUnitId] = useState(lead.unit_id ?? "");
  const [units, setUnits] = useState<Unit[]>([]);
  const [temperature, setTemperature] = useState<LeadTemperature>(lead.temperature);
  const [stage, setStage] = useState<string>(lead.stage);
  const [paymentDraft, setPaymentDraft] = useState<StagePaymentDraft>(() => emptyStagePayment(lead.stage));

  const [projects, setProjects] = useState<SelectOption[]>([]);
  const [weekLoad, setWeekLoad] = useState<Record<string, number>>({});

  const [photo, setPhoto] = useState<File | null>(null);
  const [callMinutes, setCallMinutes] = useState("");
  const [callSeconds, setCallSeconds] = useState("");
  const [callScreenshot, setCallScreenshot] = useState<File | null>(null);
  const [durationRead, setDurationRead] = useState<DurationRead>("reading");
  const latestScreenshot = useRef<File | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Each piece is optional context — the form still works if one of them fails to load.
    getPartnerProjects()
      .then((list) => !cancelled && setProjects(list.map((p) => ({ id: p.id, name: p.project_name }))))
      .catch(() => {});
    getWeekLoad(today)
      .then((rows) => !cancelled && setWeekLoad(Object.fromEntries(rows.map((r) => [r.date, r.count]))))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [today]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    getUnits({ project_id: projectId, limit: 500 })
      .then((res) => !cancelled && setUnits(res.data))
      .catch(() => !cancelled && setUnits([]));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const isPaymentTask = taskType in PAYMENT_TASKS;
  const needsPhoto = PHOTO_TASKS.includes(taskType);
  // An unanswered call counts as a 0-second attempt, so only answered calls need the proof.
  const needsCallProof = taskType === "call" && subTask !== "not_answered";
  const callDurationSec = (Number(callMinutes) || 0) * 60 + (Number(callSeconds) || 0);
  const approvesOwnMeetings = useCan("approvals.decide");
  // Only units still on the market, plus any this lead already holds.
  const unitOptions: SelectOption[] = projectId
    ? units
        .filter((u) => u.project_id === projectId && (u.status === "available" || u.lead?.id === lead.id))
        .map((u) => ({ id: u.id, name: `${u.unit_number} · ${unitStatusLabel(u.status)}` }))
    : [];
  const selectedUnit = units.find((u) => u.id === unitId);
  const reachedStatus =
    nextTask === "closed_won" ? "sold" : subTask === "received" ? PAYMENT_TASKS[taskType] : undefined;

  function handleTaskTypeChange(next: string) {
    setTaskType(next);
    // The two kinds of task have different outcomes, so the sub-task can't carry over.
    if ((next in PAYMENT_TASKS) !== isPaymentTask) setSubTask(next in PAYMENT_TASKS ? "received" : "followed_up");
  }

  const isTerminal = TERMINAL_NEXT_TASKS.includes(nextTask);
  // Closing the deal is a move to Sold, whatever the stage picker says.
  const targetStage = nextTask === "closed_won" ? "sold" : stage;
  const paymentNeeded = needsPayment(lead.stage, targetStage);
  const week = Array.from({ length: 7 }, (_, i) => new Date(now.getTime() + i * 86_400_000));

  async function handleScreenshotChange(file: File | null) {
    // Cancelling the file picker keeps the screenshot already chosen.
    if (!file) return;
    latestScreenshot.current = file;
    setCallScreenshot(file);
    setCallMinutes("");
    setCallSeconds("");
    setError(null);
    setDurationRead("reading");
    const seconds = await readCallDuration(file).catch(() => null);
    if (latestScreenshot.current !== file) return;
    if (seconds) {
      setCallMinutes(String(Math.floor(seconds / 60)));
      setCallSeconds(String(seconds % 60));
    }
    setDurationRead(seconds === null ? "failed" : seconds === 0 ? "unanswered" : "found");
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!nextTask) return setError("Select the next task.");
    if (isPaymentTask && subTask === "received" && !unitId) {
      return setError("Select the unit this payment is for.");
    }
    if (needsPhoto && !photo) return setError("Add a photo of the meeting.");
    if (needsPhoto && photo && photo.size > MAX_PHOTO_BYTES) return setError("The photo is too large — the limit is 10 MB.");
    if (needsCallProof) {
      if (!callScreenshot) return setError("Add a screenshot of the call showing its duration.");
      if (callScreenshot.size > MAX_PHOTO_BYTES) return setError("The screenshot is too large — the limit is 10 MB.");
      if (durationRead === "reading") return setError("Wait a moment — the call duration is still being read.");
      if (Number(callSeconds) > 59) return setError("Seconds must be between 0 and 59.");
      if (callDurationSec <= 0) return setError("Enter how long the call lasted.");
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const meetingPhotoKey = needsPhoto && photo ? await uploadMeetingPhoto(photo) : undefined;
      const callScreenshotKey = needsCallProof && callScreenshot ? await uploadCallScreenshot(callScreenshot) : undefined;
      await logTask({
        lead_id: lead.id,
        meeting_photo_key: meetingPhotoKey,
        call_duration_sec: needsCallProof ? callDurationSec : undefined,
        call_screenshot_key: callScreenshotKey,
        task_type: taskType,
        sub_task: subTask,
        completed_date: completedDate,
        // The server stores a time on every task, so one left empty is saved as now.
        completed_time: completedTime || toTimeInput(new Date()),
        comment,
        next_task: nextTask,
        deadline_date: isTerminal ? undefined : deadlineDate,
        deadline_time: isTerminal ? undefined : deadlineTime || toTimeInput(new Date()),
        project_id: projectId || undefined,
        unit_id: unitId || undefined,
        temperature,
        stage: targetStage !== lead.stage ? targetStage : undefined,
        payment: paymentNeeded ? toStagePayment(paymentDraft) : undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 px-4 py-5 sm:px-6">
      <section className="flex flex-col gap-4">
        <SectionTitle>Current task</SectionTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Task" htmlFor="task-type" required>
            <Select id="task-type" value={taskType} onChange={handleTaskTypeChange} options={TASK_TYPES} />
          </Field>
          <Field label="Sub-task" htmlFor="task-sub" required>
            <Select
              id="task-sub"
              value={subTask}
              onChange={setSubTask}
              options={isPaymentTask ? PAYMENT_SUB_TASKS : SUB_TASKS}
            />
          </Field>
        </div>

        <div className={`grid grid-cols-1 gap-4 ${needsPhoto ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <Field label="Completion date" htmlFor="task-completed-date" required>
            <input
              id="task-completed-date"
              type="date"
              required
              max={today}
              value={completedDate}
              onChange={(e) => setCompletedDate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Completion time" htmlFor="task-completed-time">
            <input
              id="task-completed-time"
              type="time"
              value={completedTime}
              onChange={(e) => setCompletedTime(e.target.value)}
              className={inputClass}
            />
          </Field>
          {needsPhoto && (
            <Field label="Meeting photo" required>
              <MeetingPhotoField photo={photo} onChange={setPhoto} />
            </Field>
          )}
        </div>
        {needsPhoto && (
          <p className="-mt-2 text-xs text-muted">
            {approvesOwnMeetings
              ? "You can approve meetings, so this one counts on the dashboard straight away."
              : "A manager approves the photo before this meeting counts on the dashboard."}
          </p>
        )}

        {needsCallProof && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Call screenshot" required>
                <MeetingPhotoField photo={callScreenshot} onChange={handleScreenshotChange} addLabel="+ Add screenshot" />
              </Field>
              {callScreenshot && durationRead !== "reading" && (
                <Field label="Call duration" htmlFor="task-call-minutes" required>
                  <div className="flex items-center gap-2">
                    <input
                      id="task-call-minutes"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={240}
                      placeholder="0"
                      aria-label="Minutes"
                      value={callMinutes}
                      onChange={(e) => setCallMinutes(e.target.value)}
                      className={inputClass}
                    />
                    <span className="shrink-0 text-sm text-muted">min</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={59}
                      placeholder="0"
                      aria-label="Seconds"
                      value={callSeconds}
                      onChange={(e) => setCallSeconds(e.target.value)}
                      className={inputClass}
                    />
                    <span className="shrink-0 text-sm text-muted">sec</span>
                  </div>
                </Field>
              )}
            </div>
            {callScreenshot && (
              <p role="status" className={`-mt-2 text-xs ${DURATION_NOTES[durationRead].className}`}>
                {DURATION_NOTES[durationRead].text}
              </p>
            )}
            <p className="-mt-2 text-xs text-muted">
              Take the screenshot of the call log right after the call, so this call is the latest one. On the dashboard, under
              30 sec counts as an attempt, 30–60 sec as non qualified and over 1 min as qualified.
            </p>
          </>
        )}

        <Field label="Comment" htmlFor="task-comment" required>
          <textarea
            id="task-comment"
            rows={3}
            required
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Enter comment"
            className={`${inputClass} resize-y`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">Suggested comments:</span>
            {SUGGESTED_COMMENTS.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => setComment(text)}
                className="rounded-full border border-border px-2.5 py-0.5 text-xs text-ink transition-colors hover:bg-dash-bg"
              >
                + {text}
              </button>
            ))}
          </div>
        </Field>
      </section>

      <section className="flex flex-col gap-4">
        <SectionTitle>Next task</SectionTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Next task" htmlFor="task-next" required>
            <Select
              id="task-next"
              value={nextTask}
              onChange={setNextTask}
              options={NEXT_TASKS}
              placeholder="Select next task"
            />
            {nextTask === "closed_won" && (
              <p className="text-xs text-muted">This lead&apos;s stage will be set to Sold.</p>
            )}
          </Field>
          <Field label="Stage" htmlFor="task-stage">
            <Select
              id="task-stage"
              value={targetStage}
              onChange={(next) => {
                setStage(next);
                setPaymentDraft(emptyStagePayment(next));
              }}
              options={pickableLeadStages(targetStage).map((entry) => ({ id: entry.id, name: entry.label }))}
            />
          </Field>

          {!isTerminal && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Deadline" htmlFor="task-deadline-date" required>
                <input
                  id="task-deadline-date"
                  type="date"
                  required
                  min={today}
                  value={deadlineDate}
                  onChange={(e) => setDeadlineDate(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Deadline time" htmlFor="task-deadline-time">
                <input
                  id="task-deadline-time"
                  type="time"
                  value={deadlineTime}
                  onChange={(e) => setDeadlineTime(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          )}
        </div>

        {!isTerminal && (
          <div className="grid grid-cols-7 gap-1.5">
            {week.map((day) => {
              const key = toDateInput(day);
              const count = weekLoad[key] ?? 0;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDeadlineDate(key)}
                  title={`${count} open task${count === 1 ? "" : "s"} due`}
                  className={`flex flex-col items-center rounded-lg border bg-white py-1.5 transition-colors ${
                    key === deadlineDate ? "border-ink" : "border-border hover:bg-dash-bg"
                  }`}
                >
                  <span className="text-[11px] uppercase text-muted">
                    {day.toLocaleDateString("en-US", { weekday: "short" })}
                  </span>
                  <span className="text-sm font-semibold text-ink">{day.getDate()}</span>
                  <span className={`text-[11px] font-bold ${loadClass(count)}`}>{count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Project" htmlFor="task-project">
            <Select
              id="task-project"
              value={projectId}
              onChange={(next) => {
                setProjectId(next);
                // A unit belongs to one project, so it can't survive a project change.
                setUnitId("");
              }}
              options={[NO_PROJECT, ...projects]}
            />
          </Field>
          <Field label="Unit" htmlFor="task-unit" required={isPaymentTask && subTask === "received"}>
            <Select
              id="task-unit"
              value={unitId}
              onChange={setUnitId}
              options={[NO_UNIT, ...unitOptions]}
              placeholder={projectId ? "Select unit" : "Select a project first"}
            />
            {selectedUnit && reachedStatus && (
              <p className="text-xs text-muted">
                Unit {selectedUnit.unit_number} will be marked {unitStatusLabel(reachedStatus)}.
              </p>
            )}
          </Field>
          <Field label="Leads classification" required>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(TEMP_STYLES) as LeadTemperature[]).map((temp) => (
                <button
                  key={temp}
                  type="button"
                  onClick={() => setTemperature(temp)}
                  aria-pressed={temperature === temp}
                  className={`rounded-xl border bg-white py-2 text-sm font-bold ${
                    temperature === temp ? TEMP_STYLES[temp] : "border-border text-ink"
                  }`}
                >
                  {temp.charAt(0) + temp.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </section>

      {paymentNeeded && (
        <section className="flex flex-col gap-4">
          <SectionTitle>Payment received</SectionTitle>
          <p className="-mt-2 text-xs text-muted">
            Moving this lead to {leadStageLabel(targetStage)} records the payment and sends it for verification.
          </p>
          <StagePaymentFields idPrefix="task-payment" value={paymentDraft} onChange={setPaymentDraft} />
        </section>
      )}

      <PaymentError error={error} customerId={lead.customer_id} />

      <div className="flex items-center justify-end gap-4">
        <button
          type="button"
          onClick={onClose}
          className="text-sm font-medium text-muted transition-colors hover:text-ink"
        >
          Close
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-xl bg-ink px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Saving..." : "Save task"}
        </button>
      </div>
    </form>
  );
}
