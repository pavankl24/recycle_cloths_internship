/**
 * OPTIONAL demo dataset for the admin dashboard: ~300 donations over the last
 * 12 weeks across Indian cities, with realistic lifecycles (requests, answers,
 * reschedules, pickups, distribution, ratings, a few complaints) and
 * believable gaps between steps. Written straight into the real tables
 * (donations, donation_items, collection_requests, status_history,
 * slot_proposals, ratings, complaints), exactly as the app would.
 *
 * Every row is flagged (users.demo_dataset / donations.demo_dataset) or hangs
 * off a flagged row, so it can be removed again:
 *
 *   npm run db:demo            # create (skipped if it already exists)
 *   npm run db:demo -- wipe    # remove it
 *
 * The accounts cannot log in (random password nobody knows) and use the
 * reserved demo-dataset.example domain.
 */
import type pg from 'pg';
import { randomBytes } from 'node:crypto';
import { encryptField } from '../src/lib/fieldCrypto';
import { hashPassword } from '../src/lib/password';
import { connect, initFieldCrypto } from './env';

const DOMAIN = 'demo-dataset.example';
const H = 3_600_000;
const D = 24 * H;

/** Deterministic PRNG so the dataset looks the same every time. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITIES = [
  { city: 'Bengaluru', pin: '5600', weight: 18 },
  { city: 'Mumbai', pin: '4000', weight: 16 },
  { city: 'Delhi', pin: '1100', weight: 15 },
  { city: 'Hyderabad', pin: '5000', weight: 11 },
  { city: 'Chennai', pin: '6000', weight: 10 },
  { city: 'Pune', pin: '4110', weight: 9 },
  { city: 'Kolkata', pin: '7000', weight: 8 },
  { city: 'Jaipur', pin: '3020', weight: 5 },
  { city: 'Ahmedabad', pin: '3800', weight: 5 },
  { city: 'Lucknow', pin: '2260', weight: 3 },
];
const FIRST = ['Aarav', 'Ananya', 'Rohan', 'Priya', 'Karthik', 'Meera', 'Arjun', 'Divya', 'Siddharth', 'Neha', 'Vikram', 'Sneha', 'Rahul', 'Pooja', 'Aditya', 'Lakshmi', 'Farhan', 'Zoya', 'Harpreet', 'Nikhil', 'Ishita', 'Manoj', 'Shalini', 'Tanvi', 'Yash', 'Fatima', 'Gopal', 'Kavitha', 'Deepak', 'Ritu'];
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Patel', 'Nair', 'Gupta', 'Khan', 'Das', 'Menon', 'Singh', 'Joshi', 'Rao', 'Banerjee', 'Kulkarni', 'Pillai', 'Verma', 'Shaikh', 'Mehta'];
const ORG_WORDS = ['Seva', 'Asha', 'Sahyog', 'Prerna', 'Ujjwal', 'Saathi', 'Nirmal', 'Aangan', 'Sankalp', 'Disha', 'Umeed', 'Jyoti', 'Kiran', 'Sneh'];
const ORG_KINDS = ['Foundation', 'Trust', 'Welfare Society', 'Children’s Home', 'Seva Kendra'];
const STREETS = ['MG Road', 'Station Road', 'Gandhi Nagar', 'Nehru Street', 'Lake View Road', 'Temple Street', 'Market Lane', 'Park Avenue', 'Main Road', 'Church Street'];
const REJECT = ['We have enough of these items this month', 'No storage space right now', 'We cannot collect from this area this week', 'Our volunteers are away this month'];
const CANCEL = ['Gave the items to a neighbour', 'Moving house earlier than planned', 'Family wants to keep some items', 'Found a closer collection point'];
const COLLECT_NOTES = [null, 'Collected all bags', 'Picked up, thank you!', 'Items in good condition'];
const DIST_NOTES = [null, 'Given at our weekend clothing bank', 'Distributed to families at the shelter', 'Shared with children at our home'];
const COMMENTS = [null, null, 'Very smooth pickup', 'Kind and on time', 'Took a while to schedule', 'Great work by the volunteers', 'Pickup was delayed but they called ahead'];

export async function generateDemoDataset(
  db: pg.Client,
  opts: { donations?: number; donors?: number; orgScale?: number; seed?: number; quiet?: boolean } = {},
) {
  const exists = (await db.query(`SELECT 1 FROM donations WHERE demo_dataset LIMIT 1`)).rowCount;
  if (exists) {
    if (!opts.quiet) console.log('Demo dataset already exists (run with "wipe" first to recreate it).');
    return { created: false };
  }
  const R = rng(opts.seed ?? 42);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)]!;
  const between = (a: number, b: number) => a + R() * (b - a);
  const weighted = () => {
    const total = CITIES.reduce((s, c) => s + c.weight, 0);
    let x = R() * total;
    for (const c of CITIES) if ((x -= c.weight) < 0) return c;
    return CITIES[0]!;
  };
  const now = Date.now();
  const at = (t: number) => new Date(t);

  const cats = (await db.query<{ id: number; name: string; parent_id: number | null }>('SELECT id, name, parent_id FROM categories WHERE active')).rows;
  const leaves = cats.filter((c) => c.parent_id !== null);
  const parents = cats.filter((c) => c.parent_id === null);
  if (!leaves.length) throw new Error('Run `npm run db:seed` first (categories are missing).');
  const { hash, salt } = await hashPassword(randomBytes(24).toString('hex'), 10_000);
  const adminId = (await db.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`)).rows[0]?.id ?? null;

  await db.query('BEGIN');
  try {
    // ── Organizations (1–2 per city; one pending, one suspended) ──────────
    const orgs: { id: string; userId: string; city: string; cats: number[]; usable: boolean }[] = [];
    let n = 0;
    for (const c of CITIES) {
      const count = (c.weight >= 10 ? 2 : 1) * (opts.orgScale ?? 1);
      for (let i = 0; i < count; i++, n++) {
        const status = n === 7 ? 'pending' : 'verified';
        const suspended = n === 11;
        const name = `${ORG_WORDS[n % ORG_WORDS.length]} ${ORG_KINDS[n % ORG_KINDS.length]} ${c.city}`;
        const created = now - between(100, 140) * D;
        const user = (
          await db.query<{ id: string }>(
            `INSERT INTO users (role, name, email, password_hash, salt, demo_dataset, created_at)
             VALUES ('ngo', $1, $2, $3, $4, true, $5) RETURNING id`,
            [`${pick(FIRST)} ${pick(LAST)}`, `dd.ngo.${n}@${DOMAIN}`, hash, salt, at(created)],
          )
        ).rows[0]!.id;
        const org = (
          await db.query<{ id: string }>(
            `INSERT INTO organizations (user_id, type, name, city, service_cities, verification_status, verified_at, verified_by,
                                        suspended, description, submitted_at, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING id`,
            [user, n % 5 === 3 ? 'orphanage' : 'ngo', name, c.city, [c.city], status, status === 'verified' ? at(created + 2 * D) : null,
             status === 'verified' ? adminId : null, suspended, `Demo organization collecting clothes and household items in ${c.city}.`, at(created)],
          )
        ).rows[0]!.id;
        const chosen = n % 3 === 0 ? parents.map((p) => p.id) : [pick(parents).id, ...leaves.filter(() => R() < 0.3).map((l) => l.id)];
        for (const cid of [...new Set(chosen)]) await db.query('INSERT INTO org_categories (org_id, category_id) VALUES ($1, $2)', [org, cid]);
        orgs.push({ id: org, userId: user, city: c.city, cats: chosen, usable: status === 'verified' });
      }
    }

    // ── Donors (each with one address in their city) ─────────────────────
    const donors: { id: string; addressId: string; city: string; pin: string }[] = [];
    for (let i = 0; i < (opts.donors ?? 140); i++) {
      const c = weighted();
      const created = now - between(20, 120) * D;
      const id = (
        await db.query<{ id: string }>(
          `INSERT INTO users (role, name, email, password_hash, salt, demo_dataset, created_at)
           VALUES ('donor', $1, $2, $3, $4, true, $5) RETURNING id`,
          [`${pick(FIRST)} ${pick(LAST)}`, `dd.donor.${i}@${DOMAIN}`, hash, salt, at(created)],
        )
      ).rows[0]!.id;
      const pin = `${c.pin}${String(10 + Math.floor(R() * 89)).padStart(2, '0')}`;
      const addressId = (
        await db.query<{ id: string }>(
          `INSERT INTO addresses (user_id, line1, city, pincode, is_default, created_at) VALUES ($1, $2, $3, $4, true, $5) RETURNING id`,
          [id, await encryptField(`${1 + Math.floor(R() * 200)}, ${pick(STREETS)}`), c.city, pin, at(created)],
        )
      ).rows[0]!.id;
      await db.query('INSERT INTO donor_profiles (user_id, default_address_id) VALUES ($1, $2)', [id, addressId]);
      donors.push({ id, addressId, city: c.city, pin });
    }
    // A third of the donors give again and again (drives the repeat-donation rate).
    const regulars = donors.slice(0, 45);

    // ── Donations ────────────────────────────────────────────────────────
    const total = opts.donations ?? 300;
    let made = 0;
    for (let i = 0; i < total; i++) {
      const donor = R() < 0.45 ? pick(regulars) : pick(donors);
      // More donations recently (the platform is growing).
      const created = now - 84 * D * (1 - Math.sqrt(R())) - between(0.2, 6) * H;
      const history: { from: string | null; to: string; at: number; by: string | null; reason?: string | null }[] = [
        { from: null, to: 'DRAFT', at: created, by: donor.id },
      ];
      const requests: { orgId: string; status: string; created: number; responded: number | null; reason?: string; note?: string | null }[] = [];
      const slots: { role: string; by: string; kind: string; start: number; end: number; status: string; created: number; responded: number | null; reason?: string }[] = [];
      let status = 'DRAFT';
      let t = created;
      let orgId: string | null = null;
      let orgUser: string | null = null;
      let statusReason: string | null = null;
      let respondedAt: number | null = null;
      let expiresAt: number | null = null;
      let schedStart: number | null = null;
      let schedEnd: number | null = null;
      let reschedules = 0;
      let collectedAt: number | null = null;
      let distributedAt: number | null = null;
      let helped: number | null = null;
      let collectedNote: string | null = null;
      let distNote: string | null = null;
      const move = (to: string, when: number, by: string | null, reason?: string | null) => {
        history.push({ from: status, to, at: when, by, reason: reason ?? null });
        status = to;
        t = when;
      };
      const local = orgs.filter((o) => o.city === donor.city && o.usable);

      const roll = R();
      if (roll < 0.03 || !local.length) {
        // stays a draft
      } else if (roll < 0.06) {
        move('CANCELLED', t + between(1, 48) * H, donor.id, null);
      } else {
        const tried = new Set<string>();
        for (let attempt = 0; attempt < 2; attempt++) {
          const options = local.filter((o) => !tried.has(o.id));
          if (!options.length) break;
          const org = pick(options);
          tried.add(org.id);
          const reqAt = t + between(0.1, attempt ? 30 : 6) * H;
          if (reqAt > now) break;
          orgId = org.id;
          orgUser = org.userId;
          move('REQUESTED', reqAt, donor.id);
          expiresAt = reqAt + 5 * D;
          const respondAt = reqAt + Math.min(110, Math.exp(between(0.5, 4.2))) * H; // mostly 2–40 h
          if (R() < 0.06 && expiresAt < now) {
            requests.push({ orgId: org.id, status: 'expired', created: reqAt, responded: null });
            move('EXPIRED', expiresAt + between(0, 1) * H, null);
            if (R() < 0.5) continue;
            break;
          }
          if (respondAt > now) {
            requests.push({ orgId: org.id, status: 'pending', created: reqAt, responded: null });
            break;
          }
          if (R() < 0.15) {
            const reason = pick(REJECT);
            requests.push({ orgId: org.id, status: 'rejected', created: reqAt, responded: respondAt, reason });
            statusReason = reason;
            respondedAt = respondAt;
            move('REJECTED', respondAt, org.userId, reason);
            if (R() < 0.6) continue;
            break;
          }
          // Accepted
          respondedAt = respondAt;
          expiresAt = null;
          statusReason = null;
          const req = { orgId: org.id, status: 'accepted', created: reqAt, responded: respondAt, note: R() < 0.4 ? 'Thank you! We will call to fix a time.' : null };
          requests.push(req);
          move('ACCEPTED', respondAt, org.userId, req.note);
          if (R() < 0.05) {
            const cancelAt = t + between(2, 40) * H;
            if (cancelAt < now) {
              req.status = 'cancelled';
              move('CANCELLED', cancelAt, donor.id, pick(CANCEL));
              statusReason = history.at(-1)!.reason ?? null;
            }
            break;
          }
          // Scheduling
          const proposer = R() < 0.5 ? 'donor' : 'ngo';
          const proposedAt = t + between(1, 24) * H;
          const acceptedAt = proposedAt + between(1, 20) * H;
          if (acceptedAt > now) break;
          const day = Math.floor((acceptedAt + 330 * 60_000) / D) * D - 330 * 60_000 + Math.ceil(between(1, 5)) * D; // IST midnight, 1–5 days later
          const start = day + Math.floor(between(9, 17)) * H;
          slots.push({ role: proposer, by: proposer === 'donor' ? donor.id : org.userId, kind: 'initial', start, end: start + 2 * H, status: 'accepted', created: proposedAt, responded: acceptedAt });
          schedStart = start;
          schedEnd = start + 2 * H;
          move('SCHEDULED', acceptedAt, proposer === 'donor' ? org.userId : donor.id);
          if (R() < 0.1 && start - 6 * H > acceptedAt) {
            const askAt = acceptedAt + between(1, Math.max(2, (start - acceptedAt) / H - 4)) * H;
            const okAt = askAt + between(1, 6) * H;
            if (okAt < now && okAt < start) {
              const newStart = start + D;
              slots.push({ role: 'ngo', by: org.userId, kind: 'reschedule', start: newStart, end: newStart + 2 * H, status: 'accepted', created: askAt, responded: okAt, reason: 'Our van is in service that day' });
              schedStart = newStart;
              schedEnd = newStart + 2 * H;
              reschedules = 1;
            }
          }
          // Collection (4% are missed and stay SCHEDULED).
          const collectAt = schedStart + between(0.2, 2.5) * H;
          if (collectAt > now || R() < 0.04) break;
          collectedAt = collectAt;
          collectedNote = pick(COLLECT_NOTES);
          move('COLLECTED', collectAt, org.userId, collectedNote);
          const distAt = collectAt + between(1, 7) * D;
          if (distAt > now) break;
          distributedAt = distAt;
          helped = R() < 0.6 ? Math.ceil(between(1, 40)) : null;
          distNote = pick(DIST_NOTES);
          move('DISTRIBUTED', distAt, org.userId, distNote);
          break;
        }
      }

      const donation = (
        await db.query<{ id: string }>(
          `INSERT INTO donations (donor_id, org_id, status, pickup_address_id, created_at, updated_at, expires_at, responded_at,
                                  status_reason, scheduled_start, scheduled_end, reschedule_count, collected_at, collected_note,
                                  distributed_at, distribution_note, beneficiaries_helped, completed_at,
                                  reminder_sent_at, missed_alert_sent_at, rate_nudge_sent_at, demo_dataset)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $15,
                   CASE WHEN $10::timestamptz < now() + interval '24 hours' THEN now() END,
                   CASE WHEN $11::timestamptz < now() THEN now() END,
                   CASE WHEN $15::timestamptz < now() - interval '2 days' THEN now() END,
                   true)
           RETURNING id`,
          [donor.id, orgId, status, donor.addressId, at(created), at(t), status === 'REQUESTED' && expiresAt ? at(expiresAt) : null,
           respondedAt ? at(respondedAt) : null, ['REJECTED', 'CANCELLED'].includes(status) ? statusReason : null,
           schedStart ? at(schedStart) : null, schedEnd ? at(schedEnd) : null, reschedules,
           collectedAt ? at(collectedAt) : null, collectedNote, distributedAt ? at(distributedAt) : null, distNote, helped],
        )
      ).rows[0]!.id;

      const rows = Math.ceil(between(0.01, 3));
      const used = new Set<string>();
      for (let r = 0; r < rows; r++) {
        const cat = R() < 0.55 ? pick(leaves.filter((l) => cats.find((c) => c.id === l.parent_id)?.name === 'Clothes')) ?? pick(leaves) : pick(leaves);
        const cond = pick(['new', 'like_new', 'good', 'good', 'fair'] as const);
        if (used.has(`${cat.id}:${cond}`)) continue;
        used.add(`${cat.id}:${cond}`);
        await db.query('INSERT INTO donation_items (donation_id, category_id, quantity, condition) VALUES ($1, $2, $3, $4)', [
          donation, cat.id, Math.ceil(Math.exp(between(0, 3.2))), cond,
        ]);
      }
      for (const q of requests) {
        await db.query(
          `INSERT INTO collection_requests (donation_id, org_id, status, created_at, responded_at, rejection_reason, response_note)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [donation, q.orgId, q.status, at(q.created), q.responded ? at(q.responded) : null, q.reason ?? null, q.note ?? null],
        );
      }
      for (const h of history) {
        await db.query('INSERT INTO status_history (donation_id, from_status, to_status, changed_by, reason, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [
          donation, h.from, h.to, h.by, h.reason ?? null, at(h.at),
        ]);
      }
      for (const s of slots) {
        await db.query(
          `INSERT INTO slot_proposals (donation_id, proposed_by, proposed_role, kind, slot_start, slot_end, status, reason, created_at, responded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [donation, s.by, s.role, s.kind, at(s.start), at(s.end), s.status, s.reason ?? null, at(s.created), s.responded ? at(s.responded) : null],
        );
      }
      if (distributedAt && R() < 0.7) {
        const x = R();
        const score = x < 0.5 ? 5 : x < 0.8 ? 4 : x < 0.92 ? 3 : x < 0.97 ? 2 : 1;
        const ratedAt = Math.min(now - H, distributedAt + between(2, 72) * H);
        await db.query('INSERT INTO ratings (donation_id, donor_id, score, comment, created_at) VALUES ($1, $2, $3, $4, $5)', [
          donation, donor.id, score, pick(COMMENTS), at(ratedAt),
        ]);
      }
      // A few complaints: closed ones on finished donations, open ones that disputed live donations.
      if (status === 'DISTRIBUTED' && R() < 0.03 && adminId) {
        const opened = distributedAt! + between(3, 30) * H;
        await db.query(
          `INSERT INTO complaints (donation_id, raised_by, raised_by_role, org_id, type, description, status, admin_id, resolution_note,
                                   donation_outcome, created_at, resolved_at, updated_at)
           VALUES ($1, $2, 'donor', $3, $4, $5, $6, $7, $8, 'restore', $9, $10, $10)`,
          [donation, donor.id, orgId, pick(['item_mismatch', 'behaviour', 'other']), 'Some of the items were not counted correctly at pickup.',
           R() < 0.5 ? 'resolved' : 'dismissed', adminId, 'Spoke to both sides; the count was corrected.', at(opened), at(Math.min(now - H, opened + between(4, 48) * H))],
        );
      } else if (['SCHEDULED', 'ACCEPTED'].includes(status) && R() < 0.08 && orgUser) {
        const opened = Math.min(now - H, t + between(1, 24) * H);
        await db.query(
          `INSERT INTO complaints (donation_id, raised_by, raised_by_role, org_id, type, description, previous_donation_status, created_at, updated_at)
           VALUES ($1, $2, 'donor', $3, 'no_show', 'The volunteers did not come at the agreed time and did not answer calls.', $4, $5, $5)`,
          [donation, donor.id, orgId, status, at(opened)],
        );
        await db.query(`INSERT INTO status_history (donation_id, from_status, to_status, changed_by, reason, created_at) VALUES ($1, $2, 'DISPUTED', $3, 'Problem reported: No-show', $4)`, [
          donation, status, donor.id, at(opened),
        ]);
        await db.query(`UPDATE donations SET status = 'DISPUTED', updated_at = $2 WHERE id = $1`, [donation, at(opened)]);
      }
      made++;
    }
    await db.query('COMMIT');
    if (!opts.quiet) console.log(`Demo dataset: ${orgs.length} organizations, ${donors.length} donors, ${made} donations.`);
    return { created: true, donations: made };
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
}

export async function wipeDemoDataset(db: pg.Client, opts: { quiet?: boolean } = {}) {
  await db.query('BEGIN');
  try {
    // Real (non-demo) donations sent to a demo organization would block the wipe.
    const blocking = (
      await db.query(
        `SELECT 1 FROM collection_requests cr JOIN organizations o ON o.id = cr.org_id JOIN users u ON u.id = o.user_id
           JOIN donations d ON d.id = cr.donation_id
          WHERE u.demo_dataset AND NOT d.demo_dataset LIMIT 1`,
      )
    ).rowCount;
    if (blocking) throw new Error('Some real donations were sent to demo organizations; resolve those first.');
    const d = await db.query('DELETE FROM donations WHERE demo_dataset');
    await db.query(`DELETE FROM organizations WHERE user_id IN (SELECT id FROM users WHERE demo_dataset)`);
    const u = await db.query('DELETE FROM users WHERE demo_dataset');
    await db.query('COMMIT');
    if (!opts.quiet) console.log(`Removed the demo dataset: ${d.rowCount} donations, ${u.rowCount} users.`);
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/demo-dataset.ts')) {
  const db = await connect();
  await initFieldCrypto();
  try {
    // Optional scale for performance testing (PERFORMANCE.md), e.g.
    //   npm run db:demo -- --donations 20000 --donors 3000 --org-scale 10
    const arg = (name: string) => {
      const i = process.argv.indexOf(`--${name}`);
      return i > 0 ? Number(process.argv[i + 1]) : undefined;
    };
    if (process.argv[2] === 'wipe') await wipeDemoDataset(db);
    else await generateDemoDataset(db, { donations: arg('donations'), donors: arg('donors'), orgScale: arg('org-scale') });
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
