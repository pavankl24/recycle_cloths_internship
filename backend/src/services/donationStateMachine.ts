import type { Db } from '../db/client';
import { AppError, errors } from '../lib/errors';
import { notifyEvent } from '../notifications/notifier';
import type { Role } from '../types';

/**
 * The ONE place where a donation's status changes.
 *
 * Every route that moves a donation calls transitionDonation(). It runs in a
 * transaction, locks the donation row, checks the transition map and who is
 * acting, updates the donation and related rows, writes status_history and
 * notifies the other party through the central notifier.
 *
 *   DRAFT      → REQUESTED   donor (chooses an organization)
 *   DRAFT      → CANCELLED   donor
 *   REQUESTED  → ACCEPTED    target NGO
 *   REQUESTED  → REJECTED    target NGO (reason required)
 *   REQUESTED  → CANCELLED   donor
 *   REQUESTED  → EXPIRED     system, once expires_at has passed
 *   ACCEPTED   → SCHEDULED   donor or NGO, by accepting the OTHER party's slot proposal
 *   ACCEPTED   → CANCELLED   donor (reason required)
 *   ACCEPTED   → REJECTED    target NGO backs out (reason required)
 *   SCHEDULED  → COLLECTED   target NGO
 *   SCHEDULED  → CANCELLED   donor (reason required)
 *   SCHEDULED  → REJECTED    target NGO cancels the pickup (reason required);
 *                            the donor can then choose another NGO
 *   COLLECTED  → DISTRIBUTED target NGO (optional note and beneficiaries)
 *   REJECTED   → REQUESTED   donor, choosing a NEW organization
 *   EXPIRED    → REQUESTED   donor, choosing a NEW organization
 * ACCEPTED and SCHEDULED never expire (a missed pickup raises an alert instead).
 *
 *   REQUESTED / ACCEPTED / SCHEDULED / COLLECTED → DISPUTED
 *                            donor or NGO, only by opening a complaint
 *   DISPUTED   → (previous status)  admin restores it on resolution
 *   DISPUTED   → CANCELLED   admin cancels it on resolution
 * Anything else is a 409.
 */

export const DONATION_STATUSES = [
  'DRAFT',
  'REQUESTED',
  'ACCEPTED',
  'SCHEDULED',
  'COLLECTED',
  'DISTRIBUTED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
  'DISPUTED',
] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

/** Statuses a complaint can move to DISPUTED (and an admin can restore). */
export const DISPUTABLE: DonationStatus[] = ['REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED'];
const dispute: Rule = { by: ['donor', 'ngo'], reason: 'optional' };
const resolve: Rule = { by: ['admin'], reason: 'required' };

export type Party = 'donor' | 'ngo' | 'system' | 'admin';

interface Rule {
  by: Party[];
  reason?: 'required' | 'optional';
}

export const TRANSITIONS: Record<DonationStatus, Partial<Record<DonationStatus, Rule>>> = {
  DRAFT: { REQUESTED: { by: ['donor'] }, CANCELLED: { by: ['donor'], reason: 'optional' } },
  REQUESTED: {
    ACCEPTED: { by: ['ngo'], reason: 'optional' },
    REJECTED: { by: ['ngo'], reason: 'required' },
    CANCELLED: { by: ['donor'], reason: 'optional' },
    EXPIRED: { by: ['system'] },
    DISPUTED: dispute,
  },
  ACCEPTED: {
    SCHEDULED: { by: ['donor', 'ngo'] },
    CANCELLED: { by: ['donor'], reason: 'required' },
    REJECTED: { by: ['ngo'], reason: 'required' },
    DISPUTED: dispute,
  },
  SCHEDULED: {
    COLLECTED: { by: ['ngo'], reason: 'optional' },
    CANCELLED: { by: ['donor'], reason: 'required' },
    REJECTED: { by: ['ngo'], reason: 'required' },
    DISPUTED: dispute,
  },
  COLLECTED: { DISTRIBUTED: { by: ['ngo'], reason: 'optional' }, DISPUTED: dispute },
  DISTRIBUTED: {},
  REJECTED: { REQUESTED: { by: ['donor'] } },
  EXPIRED: { REQUESTED: { by: ['donor'] } },
  CANCELLED: {},
  DISPUTED: { REQUESTED: resolve, ACCEPTED: resolve, SCHEDULED: resolve, COLLECTED: resolve, CANCELLED: resolve },
};

export const STATUS_LABEL: Record<DonationStatus, string> = {
  DRAFT: 'Draft',
  REQUESTED: 'Requested',
  ACCEPTED: 'Accepted',
  SCHEDULED: 'Scheduled',
  COLLECTED: 'Collected',
  DISTRIBUTED: 'Distributed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  DISPUTED: 'Disputed',
};

/** Statuses a party may move a donation to from `from`. */
export function allowedNext(from: DonationStatus, party: Party): DonationStatus[] {
  const rules = TRANSITIONS[from] ?? {};
  return (Object.keys(rules) as DonationStatus[]).filter((to) => rules[to]!.by.includes(party));
}

export type Actor = { type: 'user'; userId: string; role: Role } | { type: 'system' };
export const SYSTEM: Actor = { type: 'system' };
export const userActor = (auth: { sub: string; role: Role }): Actor => ({ type: 'user', userId: auth.sub, role: auth.role });

export interface TransitionOptions {
  /** Reject / cancel reason, or the note for accept / collected / distributed. */
  reason?: string | null;
  /** Organization to send the request to (→ REQUESTED only). */
  orgId?: string;
  /** Days the organization has to respond (→ REQUESTED only). Default 5. */
  requestExpiryDays?: number;
  /** The slot proposal being accepted (→ SCHEDULED only). */
  slotId?: string;
  /** People helped (→ DISTRIBUTED only). */
  beneficiariesHelped?: number | null;
  /** DISPUTED → restore: the status recorded when the dispute opened (must equal the target). */
  restoreTo?: DonationStatus;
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

export interface OrgRow {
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

const WRONG_PARTY = (allowed: Party[]) =>
  allowed.includes('system')
    ? 'Requests expire automatically; they cannot be expired by hand.'
    : allowed.includes('admin')
      ? 'Only an administrator can do this.'
      : allowed.length > 1
        ? 'Only the donor or the organization can do this.'
        : allowed[0] === 'donor'
          ? 'Only the donor can do this.'
          : 'Only the organization this donation was sent to can do this.';

/** Locks a donation and works out who the actor is to it (404 if they have no access). */
export async function lockForActor(
  tx: Db,
  donationId: string,
  actor: Actor,
): Promise<{ row: LockedDonation; party: Party; actorOrg: OrgRow | null }> {
  const row = (
    await tx.query<LockedDonation>(
      `SELECT id, donor_id, org_id, status, pickup_address_id,
              (status = 'REQUESTED' AND expires_at <= now()) AS is_overdue
         FROM donations WHERE id = $1 FOR UPDATE`,
      [donationId],
    )
  )[0];
  if (!row) throw errors.notFound('Donation not found.');

  if (actor.type === 'system') return { row, party: 'system', actorOrg: null };
  if (actor.role === 'donor') {
    if (row.donor_id !== actor.userId) throw errors.notFound('Donation not found.');
    return { row, party: 'donor', actorOrg: null };
  }
  if (actor.role === 'ngo') {
    const org =
      (
        await tx.query<OrgRow>('SELECT id, user_id, name, verification_status, suspended FROM organizations WHERE user_id = $1', [
          actor.userId,
        ])
      )[0] ?? null;
    if (!org || row.org_id !== org.id) throw errors.notFound('Donation not found.');
    return { row, party: 'ngo', actorOrg: org };
  }
  return { row, party: 'admin', actorOrg: null };
}

export async function transitionDonation(
  db: Db,
  donationId: string,
  to: DonationStatus,
  actor: Actor,
  opts: TransitionOptions = {},
): Promise<TransitionResult> {
  return db.transaction((tx) => transitionDonationTx(tx, donationId, to, actor, opts));
}

/**
 * Same as transitionDonation, inside a transaction the caller already opened
 * (e.g. a complaint and its DISPUTED change must commit together).
 */
export async function transitionDonationTx(
  tx: Db,
  donationId: string,
  to: DonationStatus,
  actor: Actor,
  opts: TransitionOptions = {},
): Promise<TransitionResult> {
  {
    // 1–2. Lock the row and identify the actor (no access → 404, no leak).
    const { row, party, actorOrg } = await lockForActor(tx, donationId, actor);
    const from = row.status;

    // 3. Is this a legal move, and is it this party's move to make?
    if (!(DONATION_STATUSES as readonly string[]).includes(from)) throw invalid(from, to);
    const rule = TRANSITIONS[from][to];
    if (!rule) throw invalid(from, to);
    if (!rule.by.includes(party)) throw errors.forbidden(WRONG_PARTY(rule.by));

    const reason = opts.reason?.trim() || null;
    if (rule.reason === 'required' && (!reason || reason.length < 3)) {
      throw errors.field('reason', 'Please give a short reason (at least 3 characters).');
    }
    if (reason && reason.length > REASON_MAX) throw errors.field('reason', `Keep it under ${REASON_MAX} characters.`);
    if (to === 'EXPIRED' && !row.is_overdue) {
      throw errors.conflict('This request has not reached its response deadline yet.', 'NOT_OVERDUE');
    }
    // A suspended or unverified NGO can only step back (REJECTED), not move a donation forward.
    if (party === 'ngo' && to !== 'REJECTED' && (actorOrg!.verification_status !== 'verified' || actorOrg!.suspended)) {
      throw errors.conflict('Your organization must be verified and active to do this.', 'ORG_NOT_ACTIVE');
    }

    const changedBy = actor.type === 'user' ? actor.userId : null;

    // 4. Apply the change.
    if (from === 'DISPUTED') {
      // Admin resolution: restore the recorded status, or cancel.
      if (to === 'CANCELLED') {
        await tx.query(
          `UPDATE donations SET status = 'CANCELLED', expires_at = NULL, status_reason = $2, updated_at = now() WHERE id = $1`,
          [donationId, reason],
        );
        await tx.query(
          `UPDATE collection_requests SET status = 'cancelled', responded_at = COALESCE(responded_at, now())
            WHERE donation_id = $1 AND status IN ('pending', 'accepted')`,
          [donationId],
        );
        await closePendingSlots(tx, donationId);
        await notifyEvent(tx, 'cancelled', donationId, { data: { reason, by: 'admin' } });
      } else {
        if (opts.restoreTo !== to) {
          throw errors.conflict('A disputed donation can only be restored to the status it had before the complaint.', 'RESTORE_MISMATCH');
        }
        // A restored request gets at least two more days for the NGO to answer.
        await tx.query(
          `UPDATE donations SET status = $2, updated_at = now(),
                  expires_at = CASE WHEN $2 = 'REQUESTED' THEN GREATEST(expires_at, now() + interval '2 days') ELSE expires_at END
            WHERE id = $1`,
          [donationId, to],
        );
      }
      await tx.query(
        `INSERT INTO status_history (donation_id, from_status, to_status, changed_by, reason) VALUES ($1, $2, $3, $4, $5)`,
        [donationId, from, to, changedBy, reason],
      );
      return { donationId, from, to };
    }

    switch (to) {
      case 'DISPUTED': {
        // Only reached from complaints.service (which notifies both parties).
        await tx.query(`UPDATE donations SET status = 'DISPUTED', updated_at = now() WHERE id = $1`, [donationId]);
        await closePendingSlots(tx, donationId);
        break;
      }

      case 'REQUESTED': {
        const target = await checkTargetOrg(tx, row, opts.orgId);
        const days = opts.requestExpiryDays ?? 5;
        await tx.query(
          `UPDATE donations
              SET status = 'REQUESTED', org_id = $2, expires_at = now() + make_interval(days => $3::int),
                  responded_at = NULL, status_reason = NULL, scheduled_start = NULL, scheduled_end = NULL,
                  reschedule_count = 0, reminder_sent_at = NULL, missed_alert_sent_at = NULL, updated_at = now()
            WHERE id = $1`,
          [donationId, target.id, days],
        );
        await tx.query(`INSERT INTO collection_requests (donation_id, org_id, status) VALUES ($1, $2, 'pending')`, [donationId, target.id]);
        await notifyEvent(tx, 'request_received', donationId);
        break;
      }

      case 'ACCEPTED': {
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
        await notifyEvent(tx, 'request_accepted', donationId, { data: { note: reason } });
        break;
      }

      case 'SCHEDULED': {
        const slot = await takePendingSlot(tx, donationId, opts.slotId, party);
        await tx.query(
          `UPDATE donations SET status = 'SCHEDULED', scheduled_start = $2, scheduled_end = $3,
                  reminder_sent_at = NULL, missed_alert_sent_at = NULL, updated_at = now()
            WHERE id = $1`,
          [donationId, slot.slot_start, slot.slot_end],
        );
        await notifyEvent(tx, 'slot_accepted', donationId, { to: [slot.proposed_role], data: { slot: { start: slot.slot_start, end: slot.slot_end } } });
        break;
      }

      case 'COLLECTED': {
        await tx.query(
          `UPDATE donations SET status = 'COLLECTED', collected_at = now(), collected_note = $2, updated_at = now() WHERE id = $1`,
          [donationId, reason],
        );
        await closePendingSlots(tx, donationId);
        await notifyEvent(tx, 'collected', donationId, { data: { note: reason } });
        break;
      }

      case 'DISTRIBUTED': {
        const helped = opts.beneficiariesHelped ?? null;
        if (helped !== null && (!Number.isInteger(helped) || helped < 0 || helped > 100_000)) {
          throw errors.field('beneficiariesHelped', 'Enter a whole number between 0 and 100000.');
        }
        await tx.query(
          `UPDATE donations SET status = 'DISTRIBUTED', distributed_at = now(), distribution_note = $2,
                  beneficiaries_helped = $3, completed_at = now(), updated_at = now()
            WHERE id = $1`,
          [donationId, reason, helped],
        );
        await notifyEvent(tx, 'distributed', donationId);
        break;
      }

      case 'REJECTED': {
        await tx.query(
          `UPDATE donations SET status = 'REJECTED', responded_at = COALESCE(responded_at, now()), expires_at = NULL,
                  status_reason = $2, updated_at = now()
            WHERE id = $1`,
          [donationId, reason],
        );
        await tx.query(
          `UPDATE collection_requests SET status = 'rejected', responded_at = now(), rejection_reason = $2
            WHERE donation_id = $1 AND status IN ('pending', 'accepted')`,
          [donationId, reason],
        );
        await closePendingSlots(tx, donationId);
        if (from === 'REQUESTED') await notifyEvent(tx, 'request_rejected', donationId, { data: { reason } });
        else await notifyEvent(tx, 'cancelled', donationId, { to: ['donor'], data: { reason, by: 'ngo', from } });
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
        await closePendingSlots(tx, donationId);
        // Only an organization that still had the donation open needs to know.
        if (closed.length) await notifyEvent(tx, 'cancelled', donationId, { to: ['ngo'], data: { reason, by: 'donor', from } });
        break;
      }

      case 'EXPIRED': {
        await tx.query(`UPDATE donations SET status = 'EXPIRED', status_reason = NULL, updated_at = now() WHERE id = $1`, [donationId]);
        await tx.query(`UPDATE collection_requests SET status = 'expired' WHERE donation_id = $1 AND status = 'pending'`, [donationId]);
        await notifyEvent(tx, 'expired', donationId);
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
  }
}

interface SlotRow {
  id: string;
  proposed_role: 'donor' | 'ngo';
  kind: 'initial' | 'reschedule';
  slot_start: Date;
  slot_end: Date;
  status: string;
  in_future: boolean;
}

/**
 * Locks the pending proposal being accepted and marks it accepted. Only the
 * party that did NOT propose it may accept, and only while it's in the future.
 * Used by the → SCHEDULED transition and by reschedule acceptance.
 */
export async function takePendingSlot(tx: Db, donationId: string, slotId: string | undefined, party: Party): Promise<SlotRow> {
  if (!slotId) throw errors.field('slotId', 'Choose the proposed time to accept.');
  const slot = (
    await tx.query<SlotRow>(
      `SELECT id, proposed_role, kind, slot_start, slot_end, status, slot_start > now() AS in_future
         FROM slot_proposals WHERE id = $1 AND donation_id = $2 FOR UPDATE`,
      [slotId, donationId],
    )
  )[0];
  if (!slot) throw errors.notFound('Proposed time not found.');
  if (slot.status !== 'pending') throw errors.conflict('This proposed time was already answered or replaced.', 'SLOT_NOT_PENDING');
  if (slot.proposed_role === party) throw errors.forbidden('The other party has to accept a time you proposed.');
  if (!slot.in_future) throw errors.conflict('This proposed time has already passed. Please propose a new one.', 'SLOT_IN_PAST');
  await tx.query(`UPDATE slot_proposals SET status = 'accepted', responded_at = now() WHERE id = $1`, [slot.id]);
  return slot;
}

/** Pending proposals stop mattering once the donation moves on. */
async function closePendingSlots(tx: Db, donationId: string): Promise<void> {
  await tx.query(`UPDATE slot_proposals SET status = 'superseded', responded_at = now() WHERE donation_id = $1 AND status = 'pending'`, [
    donationId,
  ]);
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
    ? (await tx.query<{ city: string }>('SELECT city FROM addresses WHERE id = $1 AND user_id = $2', [row.pickup_address_id, row.donor_id]))[0]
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
export async function expireStaleRequests(db: Db, scope: { donorId?: string; orgId?: string; limit?: number } = {}): Promise<number> {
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
  const due = await db.query<{ id: string }>(`SELECT id FROM donations WHERE ${where.join(' AND ')} ORDER BY expires_at LIMIT $${params.length}`, params);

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
