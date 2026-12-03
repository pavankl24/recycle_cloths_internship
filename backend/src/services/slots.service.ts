import type { Db } from '../db/client';
import { errors } from '../lib/errors';
import { validateSlot } from '../lib/slotRules';
import { notifyEvent } from '../notifications/notifier';
import type { SlotInput } from '../schemas/scheduling';
import { lockForActor, takePendingSlot, transitionDonation, type Actor, type Party } from './donationStateMachine';

/**
 * Pickup scheduling. Either party proposes a time; only the other party can
 * accept or decline it. Proposing again replaces (supersedes) the pending one.
 *
 * - First agreement: accepting moves ACCEPTED → SCHEDULED through the state
 *   machine (transitionDonation).
 * - Rescheduling: the status stays SCHEDULED and the agreed slot stays valid
 *   until the new proposal is accepted. At most 3 reschedules, reason required.
 */

export const MAX_RESCHEDULES = 3;
const other = (p: 'donor' | 'ngo'): 'donor' | 'ngo' => (p === 'donor' ? 'ngo' : 'donor');

async function lockParty(tx: Db, donationId: string, actor: Actor) {
  const locked = await lockForActor(tx, donationId, actor);
  if (locked.party !== 'donor' && locked.party !== 'ngo') throw errors.forbidden('Only the donor or the organization can schedule a pickup.');
  if (locked.party === 'ngo' && (locked.actorOrg!.verification_status !== 'verified' || locked.actorOrg!.suspended)) {
    throw errors.conflict('Your organization must be verified and active to do this.', 'ORG_NOT_ACTIVE');
  }
  return locked as typeof locked & { party: 'donor' | 'ngo' };
}

function checkSlot(input: SlotInput) {
  const issues = validateSlot(new Date(input.slotStart), new Date(input.slotEnd));
  if (issues.length) throw errors.validation(issues);
}

export async function propose(db: Db, actor: Actor, donationId: string, input: SlotInput, reschedule?: { reason: string }) {
  checkSlot(input);
  return db.transaction(async (tx) => {
    const { row, party } = await lockParty(tx, donationId, actor);
    if (reschedule) {
      if (row.status !== 'SCHEDULED') throw errors.conflict('Only a scheduled pickup can be rescheduled.', 'NOT_SCHEDULED');
      const count = (await tx.query<{ n: number }>('SELECT reschedule_count AS n FROM donations WHERE id = $1', [donationId]))[0]!.n;
      if (count >= MAX_RESCHEDULES) {
        throw errors.conflict(`This pickup has already been rescheduled ${MAX_RESCHEDULES} times, the maximum.`, 'RESCHEDULE_LIMIT');
      }
    } else if (row.status === 'SCHEDULED') {
      throw errors.conflict('A pickup time is already agreed. Use “Reschedule” to change it.', 'ALREADY_SCHEDULED');
    } else if (row.status !== 'ACCEPTED') {
      throw errors.conflict('Pickup times can be proposed once the organization has accepted the donation.', 'NOT_ACCEPTED');
    }

    await tx.query(`UPDATE slot_proposals SET status = 'superseded', responded_at = now() WHERE donation_id = $1 AND status = 'pending'`, [donationId]);
    const slot = (
      await tx.query<{ id: string }>(
        `INSERT INTO slot_proposals (donation_id, proposed_by, proposed_role, kind, slot_start, slot_end, note, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          donationId,
          actor.type === 'user' ? actor.userId : null,
          party,
          reschedule ? 'reschedule' : 'initial',
          input.slotStart,
          input.slotEnd,
          input.note ?? null,
          reschedule?.reason ?? null,
        ],
      )
    )[0]!;
    await notifyEvent(tx, reschedule ? 'reschedule_proposed' : 'slot_proposed', donationId, {
      to: [other(party)],
      data: { slot: { start: new Date(input.slotStart), end: new Date(input.slotEnd) }, reason: reschedule?.reason },
    });
    return slot.id;
  });
}

export async function accept(db: Db, actor: Actor, donationId: string, slotId: string): Promise<void> {
  const current = (await db.query<{ status: string }>('SELECT status FROM donations WHERE id = $1', [donationId]))[0];
  // First agreement goes through the state machine (ACCEPTED → SCHEDULED).
  if (!current || current.status !== 'SCHEDULED') {
    await transitionDonation(db, donationId, 'SCHEDULED', actor, { slotId });
    return;
  }
  // Reschedule: status stays SCHEDULED; the agreed slot is replaced.
  await db.transaction(async (tx) => {
    const { row, party } = await lockParty(tx, donationId, actor);
    if (row.status !== 'SCHEDULED') throw errors.conflict('This pickup is no longer scheduled.', 'NOT_SCHEDULED');
    const slot = await takePendingSlot(tx, donationId, slotId, party as Party);
    await tx.query(
      `UPDATE donations SET scheduled_start = $2, scheduled_end = $3, reschedule_count = reschedule_count + 1,
              reminder_sent_at = NULL, missed_alert_sent_at = NULL, updated_at = now()
        WHERE id = $1`,
      [donationId, slot.slot_start, slot.slot_end],
    );
    await notifyEvent(tx, 'rescheduled', donationId, { to: [slot.proposed_role], data: { slot: { start: slot.slot_start, end: slot.slot_end } } });
  });
}

export async function decline(db: Db, actor: Actor, donationId: string, slotId: string, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { party } = await lockParty(tx, donationId, actor);
    const slot = (
      await tx.query<{ id: string; proposed_role: 'donor' | 'ngo'; status: string; slot_start: Date; slot_end: Date }>(
        'SELECT id, proposed_role, status, slot_start, slot_end FROM slot_proposals WHERE id = $1 AND donation_id = $2 FOR UPDATE',
        [slotId, donationId],
      )
    )[0];
    if (!slot) throw errors.notFound('Proposed time not found.');
    if (slot.status !== 'pending') throw errors.conflict('This proposed time was already answered or replaced.', 'SLOT_NOT_PENDING');
    if (slot.proposed_role === party) throw errors.forbidden('The other party has to answer a time you proposed.');
    await tx.query(`UPDATE slot_proposals SET status = 'declined', decline_reason = $2, responded_at = now() WHERE id = $1`, [slot.id, reason]);
    await notifyEvent(tx, 'slot_declined', donationId, {
      to: [slot.proposed_role],
      data: { reason, slot: { start: slot.slot_start, end: slot.slot_end } },
    });
  });
}
