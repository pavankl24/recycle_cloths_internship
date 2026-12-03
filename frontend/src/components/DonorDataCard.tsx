import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { api, apiDownload, ApiError } from '../lib/api';
import { Alert, Button, Card, CardHeader, Input, Modal, PasswordInput, useToast } from './ui';

/**
 * Donor data rights: download everything we store (JSON) and delete the
 * account. Deleting removes name, email, phone, street addresses and notes;
 * finished donations stay as anonymous records for impact statistics.
 */
export function DonorDataCard() {
  const toast = useToast();
  const { user, logout } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      await apiDownload('/donor/export', 'donate-and-reuse-export.json');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not download your data.');
    } finally {
      setDownloading(false);
    }
  }

  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!password) errs.password = 'Enter your password.';
    if (confirm !== 'DELETE') errs.confirm = 'Type DELETE in capital letters.';
    setErrors(errs);
    setProblem(null);
    if (Object.keys(errs).length) return;
    setDeleting(true);
    try {
      await api('/donor/account', { method: 'DELETE', body: { password, confirm } });
      setOpen(false);
      toast.success('Your account has been deleted.');
      logout('user');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setProblem(err instanceof ApiError ? err.message : 'Could not delete your account.');
    } finally {
      setDeleting(false);
    }
  }

  const close = () => {
    if (deleting) return;
    setOpen(false);
    setPassword('');
    setConfirm('');
    setErrors({});
    setProblem(null);
  };

  return (
    <Card>
      <CardHeader title="Your data" description="Download a copy of everything we store about you, or delete your account." />
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={download} loading={downloading}>
          Download my data
        </Button>
        {user?.demoAccount ? (
          <p className="self-center text-ink-700">Demo accounts cannot be deleted.</p>
        ) : (
          <Button variant="danger" onClick={() => setOpen(true)}>
            Delete my account
          </Button>
        )}
      </div>

      <Modal
        open={open}
        onClose={close}
        dismissible={!deleting}
        title="Delete your account?"
        description="Your name, email, phone number, saved addresses and notes are removed and you are signed out everywhere. Finished donations stay as anonymous records so organizations’ impact figures remain correct. This cannot be undone."
      >
        <form onSubmit={onDelete} noValidate className="space-y-5">
          {problem && <Alert>{problem}</Alert>}
          <PasswordInput label="Your password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
          <Input label="Type DELETE to confirm" name="confirm" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="quiet" onClick={close} disabled={deleting}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" loading={deleting}>
              Delete permanently
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
