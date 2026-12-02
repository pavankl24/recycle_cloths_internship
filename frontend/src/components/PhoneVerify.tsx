import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { formatPhone } from '../hooks/useMisc';
import { api, ApiError } from '../lib/api';
import type { User } from '../types';
import { CheckIcon, PhoneIcon } from './icons';
import { Alert, Badge, Button, Input, useToast } from './ui';

interface SendResponse {
  sentTo: string;
  expiresInSeconds: number;
  resendInSeconds: number;
  devCode?: string;
}

/**
 * Verify the account's mobile number with a 6-digit SMS code.
 * Used in the welcome setup, the profile/account pages and dashboard nudges.
 */
export function PhoneVerify({ onVerified, compact }: { onVerified?: () => void; compact?: boolean }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState<SendResponse | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  // Resend countdown.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  if (!user) return null;
  const profilePath = user.role === 'donor' ? '/donor/profile' : '/account';

  if (user.phoneVerified) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone="success">
          <CheckIcon size={16} /> Verified
        </Badge>
        <span className="text-base text-ink-700">{formatPhone(user.phone)}</span>
      </div>
    );
  }

  if (!user.phone) {
    return (
      <Alert tone="warning">
        Add a mobile number in{' '}
        <Link to={profilePath} className="font-semibold underline">
          your profile
        </Link>{' '}
        first.
      </Alert>
    );
  }

  async function send() {
    setSending(true);
    setError(undefined);
    try {
      const res = await api<SendResponse>('/users/me/phone/send-otp', { method: 'POST' });
      setSent(res);
      setCooldown(res.resendInSeconds);
      setCode('');
      toast.success(`Code sent to ${res.sentTo}.`);
      requestAnimationFrame(() => codeRef.current?.focus());
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OTP_COOLDOWN') {
        const wait = (err.details as { retryAfter?: number } | undefined)?.retryAfter ?? 60;
        setCooldown(wait);
        setSent((s) => s ?? { sentTo: formatPhone(user!.phone), expiresInSeconds: 600, resendInSeconds: wait });
      }
      setError(err instanceof ApiError ? err.message : 'Could not send the code.');
    } finally {
      setSending(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from the SMS.');
      return;
    }
    setVerifying(true);
    setError(undefined);
    try {
      const res = await api<{ user: User }>('/users/me/phone/verify', { method: 'POST', body: { code } });
      setUser(res.user);
      toast.success('Mobile number verified.');
      onVerified?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.fieldErrors.code ?? err.message);
        if (err.code === 'OTP_EXPIRED' || err.code === 'OTP_TOO_MANY_ATTEMPTS') {
          setCode('');
          setCooldown(0);
        }
      } else setError('Could not verify the code.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-4">
      {!compact && (
        <p className="flex items-center gap-2 text-base text-ink-700">
          <PhoneIcon size={20} /> We’ll send a 6-digit code by SMS to <strong className="text-ink-900">{formatPhone(user.phone)}</strong>.
        </p>
      )}

      {!sent ? (
        <>
          {error && <Alert>{error}</Alert>}
          <Button onClick={() => void send()} loading={sending}>
            Send verification code
          </Button>
        </>
      ) : (
        <form onSubmit={verify} noValidate className="space-y-4">
          {sent.devCode && (
            <Alert tone="info" title="Development mode">
              No SMS is sent locally. Your code is <strong className="font-mono text-lg tracking-widest">{sent.devCode}</strong> (also printed
              in the API terminal).
            </Alert>
          )}
          <div className="max-w-xs">
            <Input
              ref={codeRef}
              label="Verification code"
              hint={`Sent to ${sent.sentTo}. Valid for 10 minutes.`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              error={error}
              className="[&_input]:text-center [&_input]:font-mono [&_input]:text-2xl [&_input]:tracking-[0.5em]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={verifying}>
              Verify
            </Button>
            <Button variant="ghost" onClick={() => void send()} disabled={cooldown > 0 || sending}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
