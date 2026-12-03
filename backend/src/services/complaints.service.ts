import type { Db } from '../db/client';
import { audit } from '../lib/audit';
import { errors } from '../lib/errors';
import { decryptField } from '../lib/fieldCrypto';
import { notifyAdmins, notifyEvent } from '../notifications/notifier';
import type { AdminComplaintsQuery, ComplaintActionInput, CreateComplaintInput } from '../schemas/admin';
import { toPage } from '../schemas/common';
import { DISPUTABLE, lockForActor, transitionDonationTx, userActor, type DonationStatus } from './donationStateMachine';

/**
 * Complaints and disputes.
 *  - A donor or the donation's current NGO can report a problem; at most one
 *    open complaint per donation per user.
 *  - If the donation is in progress (REQUESTED / ACCEPTED / SCHEDULED /
 *    COLLECTED) it moves to DISPUTED through the state machine, and the
 *    previous status is stored on the complaint.
 *  - An admin starts the review, then resolves or dismisses. Closing a
 *    complaint closes the donation's whole dispute (other open complaints on
 *    it too) and restores the previous status or cancels the donation.
 */

const TYPE_LABEL: Record<string, string> = {
  no_show: 'No-show',
  item_mismatch: 'Items didn’t match',
  behaviour: 'Behaviour',
  other: 'Other',
};

export interface ComplaintRow {
  id: string;
  donationId: string;
  type: string;
  description: string;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed';
  raisedByRole: 'donor' | 'ngo';
  raisedBy: { id: string; name: string } | null;
  organization: { id: string; name: string } | null;
  donorName: string;
  donationStatus: DonationStatus;
  previousDonationStatus: DonationStatus | null;
  donationOutcome: 'restore' | 'cancel' | null;
  resolutionNote: string | null;
  admin: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

const SELECT = `
  SELECT c.id, c.donation_id, c.type, c.description, c.status, c.raised_by_role, c.raised_by, ru.name AS raised_by_name,
         c.org_id, o.name AS org_name, du.name AS donor_name, d.status AS donation_status, c.previous_donation_status,
         c.donation_outcome, c.resolution_note, c.admin_id, au.name AS admin_name, c.created_at, c.updated_at, c.resolved_at
    FROM complaints c
    JOIN donations d ON d.id = c.donation_id
    JOIN users du ON du.id = d.donor_id
    LEFT JOIN users ru ON ru.id = c.raised_by
    LEFT JOIN users au ON au.id = c.admin_id
    LEFT JOIN organizations o ON o.id = c.org_id`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRow = (r: any): ComplaintRow => ({
  id: r.id,
  donationId: r.donation_id,
  type: r.type,
  description: r.description,
  status: r.status,
  raisedByRole: r.raised_by_role,
  raisedBy: r.raised_by ? { id: r.raised_by, name: r.raised_by_name } : null,
  organization: r.org_id ? { id: r.org_id, name: r.org_name } : null,
  donorName: r.donor_name,
  donationStatus: r.donation_status,
  previousDonationStatus: r.previous_donation_status,
  donationOutcome: r.donation_outcome,
  resolutionNote: r.resolution_note,
  admin: r.admin_id ? { id: r.admin_id, name: r.admin_name } : null,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
  resolvedAt: r.resolved_at ? r.resolved_at.toISOString() : null,
});

export async function create(db: Db, auth: { sub: string; role: 'donor' | 'ngo' }, input: CreateComplaintInput): Promise<ComplaintRow> {
  const id = await db.transaction(async (tx) => {
    // Lock + "is this caller part of the donation?" (404 otherwise, no leak).
    const { row, party } = await lockForActor(tx, input.donationId, userActor(auth));
    if (row.status === 'DRAFT') throw errors.conflict('You can report a problem once the donation has been sent.', 'NOT_SENT');

    const existing = await tx.query(
      `SELECT 1 FROM complaints WHERE donation_id = $1 AND raised_by = $2 AND status IN ('open', 'in_review')`,
      [input.donationId, auth.sub],
    );
    if (existing.length) throw errors.conflict('You already have an open report for this donation. Our team is on it.', 'COMPLAINT_EXISTS');

    // Previous status: the current one if it can be disputed; if the donation
    // is already disputed (the other party reported first), copy theirs.
    let previous: DonationStatus | null = null;
    if (DISPUTABLE.includes(row.status)) previous = row.status;
    else if (row.status === 'DISPUTED') {
      previous =
        (
          await tx.query<{ p: DonationStatus }>(
            `SELECT previous_donation_status AS p FROM complaints
              WHERE donation_id = $1 AND status IN ('open', 'in_review') AND previous_donation_status IS NOT NULL
              ORDER BY created_at LIMIT 1`,
            [input.donationId],
          )
        )[0]?.p ?? null;
    }

    const created = (
      await tx.query<{ id: string }>(
        `INSERT INTO complaints (donation_id, raised_by, raised_by_role, org_id, type, description, previous_donation_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [input.donationId, auth.sub, party, row.org_id, input.type, input.description, previous],
      )
    )[0]!.id;

    if (DISPUTABLE.includes(row.status)) {
      await transitionDonationTx(tx, input.donationId, 'DISPUTED', userActor(auth), { reason: `Problem reported: ${TYPE_LABEL[input.type]}` });
    }
    await notifyEvent(tx, 'complaint_opened', input.donationId, { data: { by: party as 'donor' | 'ngo' } });
    await notifyAdmins(tx, 'general', `New problem report (${TYPE_LABEL[input.type]}) on a donation. Please review it.`, `/admin/complaints?open=${created}`);
    return created;
  });
  return (await byId(db, id))!;
}

export async function byId(db: Db, id: string): Promise<ComplaintRow | null> {
  const rows = await db.query(`${SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Every complaint about one donation, oldest first (one query). */
export async function forDonation(db: Db, donationId: string): Promise<ComplaintRow[]> {
  return (await db.query(`${SELECT} WHERE c.donation_id = $1 ORDER BY c.created_at`, [donationId])).map(toRow);
}

export async function mine(db: Db, userId: string) {
  const rows = await db.query(`${SELECT} WHERE c.raised_by = $1 ORDER BY c.created_at DESC LIMIT 100`, [userId]);
  return { complaints: rows.map(toRow) };
}

export async function adminList(db: Db, q: AdminComplaintsQuery) {
  const params: unknown[] = [];
  const where: string[] = [];
  if (q.status) {
    params.push(q.status);
    where.push(`c.status = $${params.length}`);
  }
  if (q.type) {
    params.push(q.type);
    where.push(`c.type = $${params.length}`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM complaints c ${w}`, params))[0]!.n;
  const countRows = await db.query<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM complaints GROUP BY status');
  const counts = { open: 0, in_review: 0, resolved: 0, dismissed: 0 } as Record<string, number>;
  for (const r of countRows) counts[r.status] = r.n;
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  // Open first (oldest first, so nothing waits too long), then the rest newest first.
  const rows = await db.query(
    `${SELECT} ${w}
     ORDER BY (c.status IN ('open', 'in_review')) DESC,
              CASE WHEN c.status IN ('open', 'in_review') THEN c.created_at END ASC,
              c.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { ...toPage(rows.map(toRow), total, q.page, q.pageSize), counts };
}

/** Complaint + both parties' contact details + the donation's other complaints. */
export async function adminDetail(db: Db, id: string) {
  const complaint = await byId(db, id);
  if (!complaint) throw errors.notFound('Complaint not found.');
  const parties = (
    await db.query<{
      donor_id: string;
      donor_name: string;
      donor_email: string;
      donor_phone: string | null;
      org_id: string | null;
      org_name: string | null;
      org_contact: string | null;
      org_phone: string | null;
      org_email: string | null;
    }>(
      `SELECT du.id AS donor_id, du.name AS donor_name, du.email AS donor_email, du.phone AS donor_phone,
              o.id AS org_id, o.name AS org_name, o.contact_person AS org_contact, o.contact_phone AS org_phone, ou.email AS org_email
         FROM donations d
         JOIN users du ON du.id = d.donor_id
         LEFT JOIN organizations o ON o.id = COALESCE($2::uuid, d.org_id)
         LEFT JOIN users ou ON ou.id = o.user_id
        WHERE d.id = $1`,
      [complaint.donationId, complaint.organization?.id ?? null],
    )
  )[0]!;
  const related = (await db.query(`${SELECT} WHERE c.donation_id = $1 AND c.id <> $2 ORDER BY c.created_at`, [complaint.donationId, id])).map(toRow);
  return {
    complaint,
    donor: { id: parties.donor_id, name: parties.donor_name, email: parties.donor_email, phone: await decryptField(parties.donor_phone) },
    organization: parties.org_id
      ? { id: parties.org_id, name: parties.org_name, contactPerson: parties.org_contact, phone: await decryptField(parties.org_phone), email: parties.org_email }
      : null,
    related,
  };
}

export async function adminAct(db: Db, adminId: string, id: string, input: ComplaintActionInput) {
  await db.transaction(async (tx) => {
    const c = (
      await tx.query<{ id: string; donation_id: string; status: string; previous_donation_status: DonationStatus | null }>(
        'SELECT id, donation_id, status, previous_donation_status FROM complaints WHERE id = $1 FOR UPDATE',
        [id],
      )
    )[0];
    if (!c) throw errors.notFound('Complaint not found.');

    if (input.action === 'start_review') {
      if (c.status !== 'open') throw errors.conflict(`Only open complaints can be put under review (this one is ${c.status.replace('_', ' ')}).`, 'INVALID_COMPLAINT_STATE');
      await tx.query(`UPDATE complaints SET status = 'in_review', admin_id = $2, updated_at = now() WHERE id = $1`, [id, adminId]);
      await audit(tx, adminId, 'complaint.start_review', 'complaint', id, input.note ? { note: input.note } : {});
      await notifyEvent(tx, 'complaint_updated', c.donation_id, { data: { text: 'Our team has started reviewing the problem reported on this donation.' } });
      return;
    }

    if (c.status !== 'open' && c.status !== 'in_review') {
      throw errors.conflict('This complaint is already closed.', 'INVALID_COMPLAINT_STATE');
    }
    const outcome = input.action === 'dismiss' ? (input.outcome ?? 'restore') : input.outcome!;
    const finalStatus = input.action === 'resolve' ? 'resolved' : 'dismissed';

    // The dispute is per donation: close every open complaint on it together.
    const closed = await tx.query<{ id: string }>(
      `UPDATE complaints SET status = $2, admin_id = $3, resolution_note = $4, donation_outcome = $5, resolved_at = now(), updated_at = now()
        WHERE donation_id = $1 AND status IN ('open', 'in_review') RETURNING id`,
      [c.donation_id, finalStatus, adminId, input.note, outcome],
    );

    const donation = (await tx.query<{ status: DonationStatus }>('SELECT status FROM donations WHERE id = $1', [c.donation_id]))[0]!;
    let donationChange: string | null = null;
    if (donation.status === 'DISPUTED') {
      const admin = userActor({ sub: adminId, role: 'admin' });
      if (outcome === 'cancel') {
        await transitionDonationTx(tx, c.donation_id, 'CANCELLED', admin, { reason: input.note });
        donationChange = 'CANCELLED';
      } else {
        const back = c.previous_donation_status;
        if (!back) throw errors.conflict('The status before the dispute is unknown; cancel the donation instead.', 'RESTORE_UNKNOWN');
        await transitionDonationTx(tx, c.donation_id, back, admin, { reason: input.note, restoreTo: back });
        donationChange = back;
      }
    }

    await audit(tx, adminId, `complaint.${input.action}`, 'complaint', id, {
      note: input.note,
      outcome,
      donationId: c.donation_id,
      donationStatus: donationChange,
      closedComplaints: closed.map((r) => r.id),
    });
    const verdict = input.action === 'resolve' ? 'resolved' : 'closed';
    const effect = donationChange === 'CANCELLED' ? ' The donation has been cancelled.' : donationChange ? ' The donation continues where it left off.' : '';
    await notifyEvent(tx, 'complaint_updated', c.donation_id, {
      data: { text: `The reported problem was ${verdict}: “${input.note}”.${effect}` },
    });
  });
  return adminDetail(db, id);
}
