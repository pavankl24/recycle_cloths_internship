import type { Db } from '../db/client';
import * as notifications from '../db/notifications.repo';
import { AppError, errors } from '../lib/errors';
import type { Role } from '../types';

/**
 * The ONE place where a donation's status changes.
 *
 * Every route that moves a donation (request, accept, reject, cancel, expire)
 * calls transitionDonation(). It runs in a transaction, locks the donation row,
 * checks the transition map and who is acting, updates the donation and its
 * collection request, writes status_history and notifies the other party.
 *
 *   DRAFT      → REQUESTED  donor (chooses an organization)
 *   DRAFT      → CANCELLED  donor
 *   REQUESTED  → ACCEPTED   the organization it was sent to
 *   REQUESTED  → REJECTED   the organization it was sent to (reason required)
 *   REQUESTED  → CANCELLED  donor
 *   REQUESTED  → EXPIRED    system, once expires_at has passed
 *   ACCEPTED   → CANCELLED  donor (reason required)
 *   REJECTED   → REQUESTED  donor, choosing a NEW organization
 *   EXPIRED    → REQUESTED  donor, choosing a NEW organization
 * Anything else is a 409.
 */

export const DONATION_STATUSES = ['DRAFT', 'REQUESTED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'EXPIRED'] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export type Party = 'donor' | 'ngo' | 'system';

interface Rule {
  by: Party;
  reason?: 'required' | 'optional';
}

export const TRANSITIONS: Record<DonationStatus, Partial<Record<DonationStatus, Rule>>> = {
  DRAFT: { REQUESTED: { by: 'donor' }, CANCELLED: { by: 'donor', reason: 'optional' } },
  REQUESTED: {
    ACCEPTED: { by: 'ngo', reason: 'optional' },
    REJECTED: { by: 'ngo', reason: 'required' },
    CANCELLED: { by: 'donor', reason: 'optional' },
    EXPIRED: { by: 'system' },
  },
  ACCEPTED: { CANCELLED: { by: 'donor', reason: 'required' } },
  REJECTED: { REQUESTED: { by: 'donor' } },
  EXPIRED: { REQUESTED: { by: 'donor' } },
  CANCELLED: {},
};

export const STATUS_LABEL: Record<DonationStatus, string> = {
  DRAFT: 'Draft',
  REQUESTED: 'Requested',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

/** Statuses a party may move a donation to from `from`. */
export function allowedNext(from: DonationStatus, party: Party): DonationStatus[] {
  const rules = TRANSITIONS[from] ?? {};
  return (Object.keys(rules) as DonationStatus[]).filter((to) => rules[to]!.by === party);
}

export type Actor = { type: 'user'; userId: string; role: Role } | { type: 'system' };
export const SYSTEM: Actor = { type: 'system' };
export const userActor = (auth: { sub: string; role: Role }): Actor => ({ type: 'user', userId: auth.sub, role: auth.role });

export interface TransitionOptions {
  /** Reject / cancel reason, or the NGO's optional note when accepting. */
  reason?: string | null;
  /** Organization to send the request to (→ REQUESTED only). */
  orgId?: string;
  /** Days the organization has to respond (→ REQUESTED only). Default 5. */
  requestExpiryDays?: number;
}

export interface TransitionResult {
  donationId: string;
  from: DonationStatus;
  to: DonationStatus;
}

interface LockedDonation {
  id: string;
  donor_id: string;
  org_id: string | null;
  status: DonationStatus;
  pickup_address_id: string | null;
  is_overdue: boolean;
}

interface OrgRow {
  id: string;
  user_id: string;
  name: string;
  verification_status: string;
  suspended: boolean;
}

const REASON_MAX = 500;

const invalid = (from: DonationStatus, to: DonationStatus) =>
  errors.conflict(
    from === to
      ? `This donation is already ${STATUS_LABEL[to].toLowerCase()}.`
      : `A donation that is ${STATUS_LABEL[from].toLowerCase()} cannot be changed to ${STATUS_LABEL[to].toLowerCase()}.`,
    'INVALID_TRANSITION',
  );

const WRONG_PARTY: Record<Party, string> = {
  donor: 'Only the donor can do this.',
  ngo: 'Only the organization this request was sent to can do this.',
  system: 'Requests expire automatically; they cannot be expired by hand.',
};

/** "Reason text" → "Reason text." */
const sentence = (s: string) => `${s.trim().replace(/[.\s]+$/, '')}.`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shortDate = (d: Date) =>
  d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export async function transitionDonation(
  db: Db,
  donationId: string,
  to: DonationStatus,
  actor: Actor,
  opts: TransitionOptions = {},
): Promise<TransitionResult> {
  return db.transaction(async (tx) => {
    // 1. Lock the donation so concurrent changes queue up behind this one.
    const row = (
      await tx.query<LockedDonation>(
        `SELECT id, donor_id, org_id, status, pickup_address_id,
                (status = 'REQUESTED' AND expires_at <= now()) AS is_overdue
           FROM donations WHERE id = $1 FOR UPDATE`,
        [donationId],
      )
    )[0];
    if (!row) throw errors.notFound('Donation not found.');
    const from = row.status;

    // 2. Who is acting? Someone with no access to the donation gets 404 (no leak).
    let party: Party;
    let actorOrg: OrgRow | null = null;
    if (actor.type === 'system') {
      party = 'system';
    } else if (actor.role === 'donor') {
      if (row.donor_id !== actor.userId) throw errors.notFound('Donation not found.');
      party = 'donor';
    } else if (actor.role === 'ngo') {
      actorOrg =
        (
          await tx.query<OrgRow>(
            'SELECT id, user_id, name, verification_status, suspended FROM organizations WHERE user_id = $1',
            [actor.userId],
          )
        )[0] ?? null;
      if (!actorOrg || row.org_id !== actorOrg.id) throw errors.notFound('Donation request not found.');
      party = 'ngo';
    } else {
      throw errors.forbidden('Administrators cannot change donation status.');
    }

    // 3. Is this a legal move, and is it this party's move to make?
    if (!(DONATION_STATUSES as readonly string[]).includes(from)) throw invalid(from, to);
    const rule = TRANSITIONS[from][to];
    if (!rule) throw invalid(from, to);
    if (rule.by !== party) throw errors.forbidden(WRONG_PARTY[rule.by]);

    const reason = opts.reason?.trim() || null;
    if (rule.reason === 'required' && (!reason || reason.length < 3)) {
      throw errors.field('reason', 'Please give a short reason (at least 3 characters).');
    }
    if (reason && reason.length > REASON_MAX) throw errors.field('reason', `Keep the reason under ${REASON_MAX} characters.`);
    if (to === 'EXPIRED' && !row.is_overdue) {
      throw errors.conflict('This request has not reached its response deadline yet.', 'NOT_OVERDUE');
    }

    const changedBy = actor.type === 'user' ? actor.userId : null;
    const donor = (
      await tx.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [row.donor_id])
    )[0]!;
    const currentOrg = row.org_id
      ? (
          await tx.query<OrgRow>(
            'SELECT id, user_id, name, verification_status, suspended FROM organizations WHERE id = $1',
            [row.org_id],
          )
        )[0] ?? null
      : null;

    const donorLink = `/donor/donations/${donationId}`;
    const ngoLink = `/ngo/requests/${donationId}`;

    // 4. Apply the change.
    switch (to) {
      case 'REQUESTED': {
        const target = await checkTargetOrg(tx, row, opts.orgId);
        const days = opts.requestExpiryDays ?? 5;
        const updated = (
          await tx.query<{ expires_at: Date }>(
            `UPDATE donations
                SET status = 'REQUESTED', org_id = $2, expires_at = now() + make_interval(days => $3::int),
                    responded_at = NULL, status_reason = NULL, updated_at = now()
              WHERE id = $1 RETURNING expires_at`,
            [donationId, target.id, days],
          )
        )[0]!;
        await tx.query(`INSERT INTO collection_requests (donation_id, org_id, status) VALUES ($1, $2, 'pending')`, [
          donationId,
          target.id,
        ]);
        const summary = (
          await tx.query<{ qty: number; city: string }>(
            `SELECT COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = $1), 0)::int AS qty,
                    (SELECT city FROM addresses WHERE id = $2) AS city`,
            [donationId, row.pickup_address_id],
          )
        )[0]!;
        await notifications.create(
          tx,
          target.user_id,
          `New donation request from ${firstName(donor.name)}: ${plural(summary.qty, 'item')} for pickup in ${summary.city}. Please respond by ${shortDate(updated.expires_at)}.`,
          ngoLink,
        );
        break;
      }

      case 'ACCEPTED': {
        if (actorOrg!.verification_status !== 'verified' || actorOrg!.suspended) {
          throw errors.conflict('Your organization must be verified and active to accept donations.', 'ORG_NOT_ACTIVE');
        }
        await tx.query(
          `UPDATE donations SET status = 'ACCEPTED', responded_at = now(), expires_at = NULL, status_reason = NULL, updated_at = now()
            WHERE id = $1`,
          [donationId],
        );
        await tx.query(
          `UPDATE collection_requests SET status = 'accepted', responded_at = now(), response_note = $2
            WHERE donation_id = $1 AND status = 'pending'`,
          [donationId, reason],
        );
        await notifications.create(
          tx,
          row.donor_id,
          `${actorOrg!.name} accepted your donation request.${reason ? ` Their note: “${reason}”` : ''} They’ll arrange the pickup with you.`,
          donorLink,
        );
        break;
      }

      case 'REJECTED': {
        await tx.query(
          `UPDATE donations SET status = 'REJECTED', responded_at = now(), expires_at = NULL, status_reason = $2, updated_at = now()
            WHERE id = $1`,
          [donationId, reason],
        );
        await tx.query(
          `UPDATE collection_requests SET status = 'rejected', responded_at = now(), rejection_reason = $2
            WHERE donation_id = $1 AND status = 'pending'`,
          [donationId, reason],
        );
        await notifications.create(
          tx,
          row.donor_id,
          `${actorOrg!.name} can’t take your donation. Reason: ${sentence(reason!)} You can choose another organization.`,
          donorLink,
        );
        break;
      }

      case 'CANCELLED': {
        await tx.query(
          `UPDATE donations SET status = 'CANCELLED', expires_at = NULL, status_reason = $2, updated_at = now() WHERE id = $1`,
          [donationId, reason],
        );
        const closed = await tx.query(
          `UPDATE collection_requests SET status = 'cancelled', responded_at = COALESCE(responded_at, now())
            WHERE donation_id = $1 AND status IN ('pending', 'accepted') RETURNING id`,
          [donationId],
        );
        // Only an organization that still had the request open needs to know.
        if (closed.length && currentOrg) {
          await notifications.create(
            tx,
            currentOrg.user_id,
            `${firstName(donor.name)} cancelled ${from === 'ACCEPTED' ? 'the donation you accepted' : 'their donation request'}.${
              reason ? ` Reason: ${sentence(reason)}` : ''
            }`,
            ngoLink,
          );
        }
        break;
      }

      case 'EXPIRED': {
        await tx.query(
          `UPDATE donations SET status = 'EXPIRED', status_reason = NULL, updated_at = now() WHERE id = $1`,
          [donationId],
        );
        await tx.query(
          `UPDATE collection_requests SET status = 'expired' WHERE donation_id = $1 AND status = 'pending'`,
          [donationId],
        );
        const orgName = currentOrg?.name ?? 'The organization';
        await notifications.create(
          tx,
          row.donor_id,
          `${orgName} didn’t respond in time, so your donation request expired. You can choose another organization.`,
          donorLink,
        );
        if (currentOrg) {
          await notifications.create(
            tx,
            currentOrg.user_id,
            `A donation request from ${firstName(donor.name)} expired because it wasn’t answered in time.`,
            ngoLink,
          );
        }
        break;
      }

      default:
        throw invalid(from, to);
    }

    // 5. Audit trail.
    await tx.query(
      `INSERT INTO status_history (donation_id, from_status, to_status, changed_by, reason) VALUES ($1, $2, $3, $4, $5)`,
      [donationId, from, to, changedBy, reason],
    );
    return { donationId, from, to };
  });
}

/**
 * Validates the organization a donation is being sent to: it must be verified
 * and not suspended, serve the pickup city, accept at least one of the
 * donation's categories, and (after a rejection or expiry) be a NEW choice.
 */
async function checkTargetOrg(tx: Db, row: LockedDonation, orgId: string | undefined): Promise<OrgRow> {
  if (!orgId) throw errors.field('orgId', 'Choose an organization to send your donation to.');

  const items = (await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM donation_items WHERE donation_id = $1', [row.id]))[0]!.n;
  if (items === 0) throw errors.conflict('Add at least one item before sending your donation.', 'NO_ITEMS');

  const address = row.pickup_address_id
    ? (
        await tx.query<{ city: string }>('SELECT city FROM addresses WHERE id = $1 AND user_id = $2', [
          row.pickup_address_id,
          row.donor_id,
        ])
      )[0]
    : undefined;
  if (!address) throw errors.field('pickupAddressId', 'Choose a pickup address before sending your donation.');

  const org = (
    await tx.query<OrgRow & { serves: boolean; matches: number; tried: boolean }>(
      `SELECT o.id, o.user_id, o.name, o.verification_status, o.suspended,
              (o.city = $3 OR $3 = ANY (o.service_cities)) AS serves,
              (SELECT count(DISTINCT di.category_id)::int FROM donation_items di
                 JOIN categories c ON c.id = di.category_id
                WHERE di.donation_id = $2
                  AND EXISTS (SELECT 1 FROM org_categories oc JOIN categories occ ON occ.id = oc.category_id
                               WHERE oc.org_id = o.id
                                 AND (oc.category_id = di.category_id OR occ.parent_id = di.category_id
                                      OR oc.category_id = c.parent_id))) AS matches,
              EXISTS (SELECT 1 FROM collection_requests cr WHERE cr.donation_id = $2 AND cr.org_id = o.id) AS tried
         FROM organizations o WHERE o.id = $1 FOR SHARE OF o`,
      [orgId, row.id, address.city],
    )
  )[0];

  if (!org || org.verification_status !== 'verified' || org.suspended) {
    throw errors.field('orgId', 'This organization is not available. Please choose a verified organization.');
  }
  if (org.tried) {
    throw errors.conflict(`You already sent this donation to ${org.name}. Please choose a different organization.`, 'ORG_ALREADY_TRIED');
  }
  if (!org.serves) throw errors.field('orgId', `${org.name} does not collect in ${address.city}.`);
  if (org.matches === 0) throw errors.field('orgId', `${org.name} does not accept any of the items in this donation.`);
  return org;
}

/**
 * Moves every REQUESTED donation whose deadline has passed to EXPIRED.
 * Runs from the Cron Trigger and lazily before donation reads (so it also
 * works in local development). Optional filters keep the lazy check cheap.
 */
export async function expireStaleRequests(
  db: Db,
  scope: { donorId?: string; orgId?: string; limit?: number } = {},
): Promise<number> {
  const params: unknown[] = [];
  const where = [`status = 'REQUESTED'`, 'expires_at <= now()'];
  if (scope.donorId) {
    params.push(scope.donorId);
    where.push(`donor_id = $${params.length}`);
  }
  if (scope.orgId) {
    params.push(scope.orgId);
    where.push(`org_id = $${params.length}`);
  }
  params.push(scope.limit ?? 200);
  const due = await db.query<{ id: string }>(
    `SELECT id FROM donations WHERE ${where.join(' AND ')} ORDER BY expires_at LIMIT $${params.length}`,
    params,
  );

  let expired = 0;
  for (const { id } of due) {
    try {
      await transitionDonation(db, id, 'EXPIRED', SYSTEM);
      expired++;
    } catch (err) {
      // Answered or cancelled a moment ago: the lock made us see the new status.
      if (!(err instanceof AppError && err.status === 409)) throw err;
    }
  }
  return expired;
}
