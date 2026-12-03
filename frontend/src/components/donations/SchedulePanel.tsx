import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import { downloadIcs, fmtSlot, istIso, istToday, slotProblem } from '../../lib/time';
import type { DonationStatus, PickupInfo, SlotProposal } from '../../types';
import { CheckIcon, ClockIcon } from '../icons';
import { Alert, Button, Card, CardHeader, Input, Modal, Textarea, cx, useToast } from '../ui';
import { ReasonDialog } from './shared';

/** Two-hour windows inside the 08:00–20:00 IST start rule. */
const WINDOWS = [8, 10, 12, 14, 16, 18].map((h) => ({ start: h, end: h + 2 }));
const label = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? ' am' : ' pm'}`;
const MAX_RESCHEDULES = 3;

/**
 * Pickup scheduling for both sides of a donation. Either party proposes a
 * time; only the other party can accept or decline it. Once scheduled,
 * either party can ask to reschedule (reason required, at most 3 times).
 */
export function SchedulePanel({
  viewer,
  donationId,
  status,
  info,
  counterpart,
  location,
  canPropose,
  canReschedule,
  onChanged,
}: {
  viewer: 'donor' | 'ngo';
  donationId: string;
  status: DonationStatus;
  info: PickupInfo;
  /** Organization name (donor view) or donor's first name (NGO view). */
  counterpart: string;
  location?: string;
  canPropose: boolean;
  canReschedule: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [picker, setPicker] = useState<'propose' | 'reschedule' | null>(null);
  const [declining, setDeclining] = useState<SlotProposal | null>(null);
  const [accepting, setAccepting] = useState(false);

  const pending = info.slots.find((s) => s.status === 'pending');
  const lastDeclined = [...info.slots].reverse().find((s) => s.status === 'declined');
  const mine = pending?.proposedRole === viewer;
  const scheduled = status === 'SCHEDULED' && info.scheduledStart && info.scheduledEnd;

  async function accept(slot: SlotProposal) {
    setAccepting(true);
    try {
      await api(`/donations/${donationId}/slots/${slot.id}/accept`, { method: 'POST', body: {} });
      toast.success(`Pickup confirmed for ${fmtSlot(slot.slotStart, slot.slotEnd)}.`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not accept this time.');
      await onChanged();
    } finally {
      setAccepting(false);
    }
  }

  async function decline(reason: string) {
    try {
      await api(`/donations/${donationId}/slots/${declining!.id}/decline`, { method: 'POST', body: { reason } });
      toast.success('Time declined. Propose another time that works for you.');
      await onChanged();
    } catch (err) {
      throw new Error(err instanceof ApiError ? (err.fieldErrors.reason ?? err.message) : 'Could not decline.');
    }
  }

  if (status !== 'ACCEPTED' && status !== 'SCHEDULED') return null;

  return (
    <Card tone={scheduled ? 'forest' : 'default'}>
      <CardHeader
        title={scheduled ? 'Pickup scheduled' : 'Pickup time'}
        description={scheduled ? undefined : 'Agree on a time. Either of you can propose one; the other confirms it.'}
      />

      {scheduled && (
        <div className="mb-4">
          <p className="flex items-center gap-2 font-display text-xl font-semibold text-forest-800">
            <ClockIcon size={22} /> {fmtSlot(info.scheduledStart!, info.scheduledEnd!)}
          </p>
          <p className="mt-1 text-sm text-ink-500">India time. {info.rescheduleCount > 0 && `Rescheduled ${info.rescheduleCount} of ${MAX_RESCHEDULES} times.`}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                downloadIcs({
                  id: donationId,
                  title: viewer === 'donor' ? `Donation pickup by ${counterpart}` : `Pickup from ${counterpart}`,
                  start: info.scheduledStart!,
                  end: info.scheduledEnd!,
                  location,
                  description: 'Donate & Reuse pickup',
                })
              }
            >
              Add to calendar
            </Button>
            {canReschedule && !pending && (
              <Button size="sm" variant="ghost" onClick={() => setPicker('reschedule')}>
                Reschedule
              </Button>
            )}
          </div>
          {!canReschedule && info.rescheduleCount >= MAX_RESCHEDULES && (
            <p className="mt-2 text-sm text-ink-500">This pickup has been rescheduled the maximum number of times.</p>
          )}
        </div>
      )}

      {pending ? (
        <div className={cx('rounded-2xl px-4 py-3 ring-1 ring-inset', mine ? 'bg-cream-100 ring-cream-300' : 'bg-saffron-50 ring-saffron-300')}>
          <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">
            {pending.kind === 'reschedule' ? 'Proposed new time' : 'Proposed time'} · {mine ? 'by you' : `by ${counterpart}`}
          </p>
          <p className="mt-1 text-lg font-semibold">{fmtSlot(pending.slotStart, pending.slotEnd)}</p>
          {pending.reason && <p className="mt-1 text-base text-ink-700">Reason: “{pending.reason}”</p>}
          {pending.note && <p className="mt-1 text-base text-ink-700">Note: “{pending.note}”</p>}
          {mine ? (
            <>
              <p className="mt-2 text-base text-ink-700">Waiting for {counterpart} to confirm.{scheduled ? ' The current time stays booked until then.' : ''}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => setPicker(scheduled ? 'reschedule' : 'propose')}>
                Propose a different time
              </Button>
            </>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" icon={<CheckIcon size={18} />} loading={accepting} onClick={() => void accept(pending)}>
                Accept this time
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setPicker(scheduled ? 'reschedule' : 'propose')} disabled={accepting || (!!scheduled && !canReschedule)}>
                Suggest another time
              </Button>
              <Button size="sm" variant="quiet" className="text-danger-700" onClick={() => setDeclining(pending)} disabled={accepting}>
                Decline
              </Button>
            </div>
          )}
        </div>
      ) : (
        !scheduled &&
        canPropose && (
          <>
            {lastDeclined && (
              <Alert tone="warning" className="mb-3">
                {lastDeclined.proposedRole === viewer ? `${counterpart} couldn’t make` : 'You declined'} {fmtSlot(lastDeclined.slotStart, lastDeclined.slotEnd)}
                {lastDeclined.declineReason && <>: “{lastDeclined.declineReason}”</>}
              </Alert>
            )}
            <Button onClick={() => setPicker('propose')} icon={<ClockIcon size={20} />}>
              Propose a pickup time
            </Button>
          </>
        )
      )}

      <SlotPickerModal
        open={picker !== null}
        mode={picker ?? 'propose'}
        donationId={donationId}
        onClose={() => setPicker(null)}
        onDone={async (msg) => {
          toast.success(msg);
          setPicker(null);
          await onChanged();
        }}
        counterpart={counterpart}
      />
      <ReasonDialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        onSubmit={decline}
        title="Decline this time?"
        description="They’ll see your reason and can propose another time."
        label="Reason"
        placeholder="e.g. I’m away that weekend"
        required
        confirmLabel="Decline time"
        tone="danger"
      />
    </Card>
  );
}

function SlotPickerModal({
  open,
  mode,
  donationId,
  onClose,
  onDone,
  counterpart,
}: {
  open: boolean;
  mode: 'propose' | 'reschedule';
  donationId: string;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  counterpart: string;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'reschedule' ? 'Reschedule the pickup' : 'Propose a pickup time'}
      description={`${counterpart} will be asked to confirm. Times are India time (IST).`}
    >
      <SlotForm mode={mode} donationId={donationId} onClose={onClose} onDone={onDone} />
    </Modal>
  );
}

function SlotForm({
  mode,
  donationId,
  onClose,
  onDone,
}: {
  mode: 'propose' | 'reschedule';
  donationId: string;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [date, setDate] = useState(istToday(1));
  const [slotWindow, setSlotWindow] = useState<{ start: number; end: number } | null>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // Windows that would start less than 2 hours from now are disabled.
  const tooSoon = (w: { start: number }) => new Date(istIso(date, w.start)).getTime() - Date.now() < 2 * 3_600_000;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    if (!slotWindow) return setError('Choose a time window.');
    if (mode === 'reschedule' && reason.trim().length < 3) return setFieldErrors({ reason: 'Please give a short reason (at least 3 characters).' });
    const slotStart = istIso(date, slotWindow.start);
    const slotEnd = istIso(date, slotWindow.end);
    const problem = slotProblem(slotStart, slotEnd);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await api(`/donations/${donationId}/${mode === 'reschedule' ? 'reschedule' : 'slots'}`, {
        method: 'POST',
        body: { slotStart, slotEnd, note: note.trim() || null, ...(mode === 'reschedule' ? { reason: reason.trim() } : {}) },
      });
      await onDone(`Proposed ${fmtSlot(slotStart, slotEnd)}. We’ve asked them to confirm.`);
    } catch (err) {
      if (err instanceof ApiError) {
        const fe = err.fieldErrors;
        setFieldErrors(fe);
        setError(fe.slotStart ?? fe.slotEnd ?? (Object.keys(fe).length ? null : err.message));
      } else setError('Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {error && <Alert>{error}</Alert>}
      <Input
        label="Date"
        type="date"
        required
        min={istToday(0)}
        max={istToday(14)}
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          setSlotWindow(null);
        }}
        hint="Within the next 14 days."
      />
      <fieldset>
        <legend className="mb-2 text-base font-semibold">Time window</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {WINDOWS.map((w) => {
            const selected = slotWindow?.start === w.start;
            const disabled = !date || tooSoon(w);
            return (
              <button
                key={w.start}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => setSlotWindow(w)}
                className={cx(
                  'min-h-12 rounded-xl px-3 text-base font-semibold ring-1 ring-inset transition-colors',
                  selected ? 'bg-forest-700 text-white ring-forest-700' : 'bg-cream-50 text-ink-700 ring-cream-300 hover:bg-forest-50',
                  disabled && 'cursor-not-allowed opacity-40 hover:bg-cream-50',
                )}
              >
                {label(w.start)} – {label(w.end)}
              </button>
            );
          })}
        </div>
      </fieldset>
      {mode === 'reschedule' && (
        <Textarea label="Why are you rescheduling?" required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} error={fieldErrors.reason} />
      )}
      <Input label="Note (optional)" maxLength={500} placeholder="e.g. Call when you reach the gate" value={note} onChange={(e) => setNote(e.target.value)} error={fieldErrors.note} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {mode === 'reschedule' ? 'Send new time' : 'Propose time'}
        </Button>
      </div>
    </form>
  );
}
