import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import { fmtDateIst } from '../../lib/time';
import type { DonationDetail } from '../../types';
import { HeartIcon, StarIcon } from '../icons';
import { Alert, Button, Card, Textarea, cx, useToast } from '../ui';

/** Shown to the donor once the donation is distributed. */
export function ImpactCard({ d }: { d: DonationDetail }) {
  const total = d.items.reduce((s, i) => s + i.quantity, 0);
  return (
    <Card tone="forest" padding="lg">
      <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-forest-700">
        <HeartIcon size={18} /> Your impact
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-4">
        <div>
          <dt className="text-base text-ink-700">Items given</dt>
          <dd className="font-display text-4xl font-semibold tabular-nums text-forest-800">{total}</dd>
        </div>
        {d.beneficiariesHelped !== null && (
          <div>
            <dt className="text-base text-ink-700">People helped</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums text-forest-800">{d.beneficiariesHelped}</dd>
          </div>
        )}
      </dl>
      <p className="mt-3 text-base text-ink-700">
        {d.organization?.name ?? 'The organization'} distributed your donation
        {d.distributedAt ? ` on ${fmtDateIst(d.distributedAt)}` : ''}. Thank you for giving!
      </p>
      {d.distributionNote && <p className="mt-2 rounded-xl bg-cream-50/80 px-3 py-2 text-base text-ink-700">“{d.distributionNote}”</p>}
    </Card>
  );
}

/** 1–5 star rating, once per donation. */
export function RatingCard({ d, onRated }: { d: DonationDetail; onRated: (next: { donation: DonationDetail }) => void }) {
  const toast = useToast();
  const [score, setScore] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (d.rating) {
    return (
      <Card>
        <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">Your rating</p>
        <Stars value={d.rating.score} />
        {d.rating.comment && <p className="mt-2 text-base text-ink-700">“{d.rating.comment}”</p>}
      </Card>
    );
  }
  if (!d.actions.rate) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!score) return setError('Choose 1 to 5 stars.');
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ donation: DonationDetail }>(`/donations/${d.id}/rating`, { method: 'POST', body: { score, comment: comment.trim() || null } });
      onRated(res);
      toast.success('Thank you for your feedback!');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your rating.');
    } finally {
      setBusy(false);
    }
  }

  const shown = hover || score;
  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <h2 className="font-display text-xl font-semibold">How did it go?</h2>
        <p className="mt-1 text-base text-ink-500">Rate the pickup and how {d.organization?.name ?? 'the organization'} handled your donation.</p>
        {error && <Alert className="mt-3">{error}</Alert>}
        <fieldset className="mt-3">
          <legend className="sr-only">Rating out of 5</legend>
          <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              // Hover only previews the stars; the radios inside are the real, keyboard-operable control.
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
              <label key={n} className="cursor-pointer rounded-lg p-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-forest-600" onMouseEnter={() => setHover(n)}>
                <input type="radio" name="score" value={n} className="sr-only" checked={score === n} onChange={() => setScore(n)} />
                <StarIcon size={36} className={cx('transition-colors', n <= shown ? 'fill-saffron-400 text-saffron-400' : 'text-ink-500/40')} />
                <span className="sr-only">{n} {n === 1 ? 'star' : 'stars'}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Textarea className="mt-3" label="Comment (optional)" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button type="submit" className="mt-3" loading={busy}>
          Submit rating
        </Button>
      </form>
    </Card>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <p className="mt-1 flex gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} size={24} className={n <= value ? 'fill-saffron-400 text-saffron-400' : 'text-ink-500/40'} />
      ))}
    </p>
  );
}
