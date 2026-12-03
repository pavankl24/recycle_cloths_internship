import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import { complaintTypeLabel, type ComplaintType } from '../../types';
import { ShieldIcon } from '../icons';
import { Alert, Button, Modal, Select, Textarea, useToast } from '../ui';

/** "Report a problem" on a donation (donor or its NGO). */
export function ReportProblem({ donationId, onReported, inProgress }: { donationId: string; onReported: () => Promise<void> | void; inProgress: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="quiet" size="sm" icon={<ShieldIcon size={18} />} onClick={() => setOpen(true)}>
        Report a problem
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Report a problem"
        description={
          inProgress
            ? 'Our team will review it. The donation is put on hold until then; both of you will be kept informed.'
            : 'Our team will review it and get back to you.'
        }
      >
        <ReportForm
          donationId={donationId}
          onDone={async () => {
            setOpen(false);
            await onReported();
          }}
          onCancel={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function ReportForm({ donationId, onDone, onCancel }: { donationId: string; onDone: () => Promise<void>; onCancel: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<ComplaintType | ''>('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!type) local.type = 'Choose what went wrong.';
    if (description.trim().length < 10) local.description = 'Please describe the problem (at least 10 characters).';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setFormError(null);
    try {
      await api('/complaints', { method: 'POST', body: { donationId, type, description: description.trim() } });
      toast.success('Thanks for telling us. Our team will review it.');
      await onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setFormError(err instanceof ApiError ? err.message : 'Could not send the report.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Alert>{formError}</Alert>}
      <Select
        label="What went wrong?"
        required
        placeholder="Choose one"
        value={type}
        onChange={(e) => setType(e.target.value as ComplaintType)}
        options={(Object.keys(complaintTypeLabel) as ComplaintType[]).map((t) => ({ value: t, label: complaintTypeLabel[t] }))}
        error={errors.type}
      />
      <Textarea label="Tell us what happened" required rows={4} maxLength={2000} showCount value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Send report
        </Button>
      </div>
    </form>
  );
}
