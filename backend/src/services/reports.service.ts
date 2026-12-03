import type { Db } from '../db/client';
import { csvStream, istStamp, type CsvValue } from '../lib/csv';
import type { AdminDonationsQuery, KpiQuery } from '../schemas/admin';
import { DONATION_COLUMNS, DONATION_FROM, donationFilters, toAdminDonation } from './adminMonitor.service';
import { kpis } from './kpi.service';

/**
 * Admin CSV reports. Streamed in pages of 500 rows; every cell goes through
 * csvCell (quoting + formula-injection protection). Same filters as the
 * matching admin screens.
 *
 * Each stream gets its OWN connection (`db`) and closes it when the stream
 * ends or is cancelled: the request's connection is closed as soon as the
 * handler returns, which is before a streamed body is read.
 */

const PAGE = 500;

export function donationsCsv(db: Db, q: Partial<AdminDonationsQuery>): ReadableStream<Uint8Array> {
  const header = [
    'Donation ID', 'Status', 'Created (IST)', 'Donor', 'Organization', 'City', 'Items', 'Item count',
    'Pickup (IST)', 'Collected (IST)', 'Distributed (IST)', 'People helped', 'Rating', 'Open complaints', 'Flag',
  ];
  async function* pages(): AsyncGenerator<CsvValue[][]> {
    try {
    for (let offset = 0; ; offset += PAGE) {
      const params: unknown[] = [];
      const where = donationFilters(q, params);
      params.push(PAGE, offset);
      const rows = (
        await db.query(`SELECT ${DONATION_COLUMNS} ${DONATION_FROM} ${where} ORDER BY d.created_at DESC, d.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params)
      ).map(toAdminDonation);
      yield rows.map((r) => [
        r.id, r.status, istStamp(r.createdAt), r.donor.name, r.organization?.name ?? '', r.city ?? '', r.itemsSummary, r.itemCount,
        istStamp(r.scheduledStart), istStamp(r.collectedAt), istStamp(r.distributedAt), r.beneficiariesHelped, r.rating, r.openComplaints, r.flagReason ?? '',
      ]);
      if (rows.length < PAGE) return;
    }
    } finally {
      await db.close();
    }
  }
  return csvStream(header, pages());
}

export function organizationsCsv(db: Db, q: { city?: string }): ReadableStream<Uint8Array> {
  const header = [
    'Organization ID', 'Name', 'Type', 'City', 'Service cities', 'Status', 'Suspended', 'Registration no.',
    'Requests received', 'Accepted', 'Distributed', 'Items distributed', 'Average rating', 'Verified (IST)', 'Created (IST)',
  ];
  async function* pages(): AsyncGenerator<CsvValue[][]> {
    try {
    for (let offset = 0; ; offset += PAGE) {
      const rows = await db.query<{
        id: string; name: string; type: string; city: string; service_cities: string[]; verification_status: string; suspended: boolean;
        registration_no: string | null; requests: number; accepted: number; distributed: number; items: number; avg_rating: string | null;
        verified_at: Date | null; created_at: Date;
      }>(
        `SELECT o.id, o.name, o.type, o.city, o.service_cities, o.verification_status, o.suspended, o.registration_no,
                (SELECT count(*)::int FROM collection_requests WHERE org_id = o.id) AS requests,
                (SELECT count(*)::int FROM collection_requests WHERE org_id = o.id AND status = 'accepted') AS accepted,
                (SELECT count(*)::int FROM donations WHERE org_id = o.id AND status = 'DISTRIBUTED') AS distributed,
                COALESCE((SELECT sum(di.quantity) FROM donation_items di JOIN donations d ON d.id = di.donation_id
                           WHERE d.org_id = o.id AND d.status = 'DISTRIBUTED'), 0)::int AS items,
                (SELECT round(avg(r.score), 2) FROM ratings r JOIN donations d ON d.id = r.donation_id WHERE d.org_id = o.id) AS avg_rating,
                o.verified_at, o.created_at
           FROM organizations o
          WHERE $1::text IS NULL OR o.city = $1 OR $1 = ANY (o.service_cities)
          ORDER BY o.name, o.id LIMIT $2 OFFSET $3`,
        [q.city ?? null, PAGE, offset],
      );
      yield rows.map((r) => [
        r.id, r.name, r.type, r.city, r.service_cities.join('; '), r.verification_status, r.suspended, r.registration_no ?? '',
        r.requests, r.accepted, r.distributed, r.items, r.avg_rating === null ? null : Number(r.avg_rating),
        istStamp(r.verified_at?.toISOString() ?? null), istStamp(r.created_at.toISOString()),
      ]);
      if (rows.length < PAGE) return;
    }
    } finally {
      await db.close();
    }
  }
  return csvStream(header, pages());
}

/** One row per KPI: current period, previous period. */
export function kpisCsv(db: Db, q: KpiQuery): ReadableStream<Uint8Array> {
  async function* pages(): AsyncGenerator<CsvValue[][]> {
    let k;
    try {
      k = await kpis(db, q);
    } finally {
      await db.close();
    }
    const c = k.current;
    const p = k.previous;
    yield [
      ['Period', `${k.period.from} to ${k.period.to}`, `${k.period.previous.from} to ${k.period.previous.to}`],
      ['City', k.period.city ?? 'All', k.period.city ?? 'All'],
      ['Registered donors (total)', k.registered.donors, ''],
      ['New donors', c.newDonors, p.newDonors],
      ['NGOs verified', k.registered.ngos.verified, ''],
      ['NGOs pending', k.registered.ngos.pending, ''],
      ['NGOs suspended', k.registered.ngos.suspended, ''],
      ['Donations created', c.donations.created, p.donations.created],
      ['Donations collected', c.donations.collected, p.donations.collected],
      ['Donations distributed', c.donations.distributed, p.donations.distributed],
      ['Items in donations created', c.items.created, p.items.created],
      ['Items collected', c.items.collected, p.items.collected],
      ['Items distributed', c.items.distributed, p.items.distributed],
      ['Repeat donation rate', c.repeatDonationRate.rate, p.repeatDonationRate.rate],
      ['Average satisfaction (1-5)', c.satisfaction.average, p.satisfaction.average],
      ['Ratings', c.satisfaction.ratings, p.satisfaction.ratings],
      ...(['1', '2', '3', '4', '5'] as const).map((s) => [`Ratings of ${s}`, c.satisfaction.distribution[s], p.satisfaction.distribution[s]] as CsvValue[]),
      ['Collection time, mean (hours)', c.collectionTimeHours.mean, p.collectionTimeHours.mean],
      ['Collection time, median (hours)', c.collectionTimeHours.median, p.collectionTimeHours.median],
      ['NGO response time, mean (hours)', c.responseTimeHours.mean, p.responseTimeHours.mean],
      ['NGO response time, median (hours)', c.responseTimeHours.median, p.responseTimeHours.median],
      ['Acceptance rate', c.acceptanceRate.rate, p.acceptanceRate.rate],
    ];
  }
  return csvStream(['Metric', 'Current period', 'Previous period'], pages());
}
