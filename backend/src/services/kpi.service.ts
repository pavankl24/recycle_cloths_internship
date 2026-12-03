import type { Db } from '../db/client';
import type { KpiQuery, TimeseriesQuery } from '../schemas/admin';

/**
 * KPI dashboard: every number is one SQL aggregate over the live tables.
 *
 * Period = India-time calendar days [from, to]. City = the pickup city.
 * A "donation" here is one that was sent to an organization at least once
 * (drafts that never went out are not counted). Each event is counted in the
 * period its own timestamp falls in: created_at, collected_at, distributed_at,
 * the rating's created_at, the NGO's answer time.
 */

const DAY = 86_400_000;
interface Range {
  from: string; // YYYY-MM-DD (IST)
  to: string;
}

/** The equally long period right before [from, to]. */
export function previousRange(r: Range): Range {
  const from = new Date(`${r.from}T00:00:00Z`).getTime();
  const to = new Date(`${r.to}T00:00:00Z`).getTime();
  const days = Math.round((to - from) / DAY) + 1;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { from: iso(from - days * DAY), to: iso(from - DAY) };
}

// $1 = from date, $2 = to date (inclusive, IST), $3 = city or NULL
const START = `(($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')`;
const END = `((($2::date) + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`;
const IN = (col: string) => `(${col} >= ${START} AND ${col} < ${END})`;
const SCOPE = `FROM donations d LEFT JOIN addresses a ON a.id = d.pickup_address_id
               WHERE ($3::text IS NULL OR a.city = $3) AND d.org_id IS NOT NULL`;
const ITEMS = `COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id), 0)`;
/**
 * Item totals for many donations at once: one grouped pass over donation_items
 * (hash join) instead of one lookup per donation. Use with ITEMS_J.
 * Measured on 20,000 donations: see docs/PERFORMANCE.md.
 */
const SCOPE_ITEMS = SCOPE.replace(
  'FROM donations d',
  'FROM donations d LEFT JOIN (SELECT donation_id, sum(quantity) AS q FROM donation_items GROUP BY donation_id) it ON it.donation_id = d.id',
);
const ITEMS_J = 'COALESCE(it.q, 0)';

const num = (v: string | number | null) => (v === null ? null : Math.round(Number(v) * 100) / 100);

export interface PeriodMetrics {
  donations: { created: number; collected: number; distributed: number };
  items: { created: number; collected: number; distributed: number };
  repeatDonationRate: { rate: number | null; repeatDonors: number; donors: number };
  satisfaction: { average: number | null; ratings: number; distribution: Record<'1' | '2' | '3' | '4' | '5', number> };
  collectionTimeHours: { mean: number | null; median: number | null; donations: number };
  responseTimeHours: { mean: number | null; median: number | null; responses: number };
  acceptanceRate: { rate: number | null; accepted: number; rejected: number };
  newDonors: number;
}

export async function periodMetrics(db: Db, r: Range, city: string | null): Promise<PeriodMetrics> {
  const p = [r.from, r.to, city];
  const counts = (
    await db.query<{ created: number; collected: number; distributed: number; i_created: number; i_collected: number; i_distributed: number }>(
      `SELECT count(*) FILTER (WHERE ${IN('d.created_at')})::int AS created,
              count(*) FILTER (WHERE ${IN('d.collected_at')})::int AS collected,
              count(*) FILTER (WHERE ${IN('d.distributed_at')})::int AS distributed,
              COALESCE(sum(${ITEMS_J}) FILTER (WHERE ${IN('d.created_at')}), 0)::int AS i_created,
              COALESCE(sum(${ITEMS_J}) FILTER (WHERE ${IN('d.collected_at')}), 0)::int AS i_collected,
              COALESCE(sum(${ITEMS_J}) FILTER (WHERE ${IN('d.distributed_at')}), 0)::int AS i_distributed
         ${SCOPE_ITEMS}`,
      p,
    )
  )[0]!;

  // Repeat donation rate: donors with ≥ 2 donations / donors with ≥ 1, among donations created in the period.
  const repeat = (
    await db.query<{ donors: number; repeaters: number }>(
      `SELECT count(*)::int AS donors, count(*) FILTER (WHERE n >= 2)::int AS repeaters
         FROM (SELECT d.donor_id, count(*) AS n ${SCOPE} AND ${IN('d.created_at')} GROUP BY d.donor_id) x`,
      p,
    )
  )[0]!;

  const ratings = (
    await db.query<{ avg: string | null; n: number; s1: number; s2: number; s3: number; s4: number; s5: number }>(
      `SELECT avg(r.score) AS avg, count(*)::int AS n,
              count(*) FILTER (WHERE r.score = 1)::int AS s1, count(*) FILTER (WHERE r.score = 2)::int AS s2,
              count(*) FILTER (WHERE r.score = 3)::int AS s3, count(*) FILTER (WHERE r.score = 4)::int AS s4,
              count(*) FILTER (WHERE r.score = 5)::int AS s5
         FROM ratings r JOIN donations d ON d.id = r.donation_id LEFT JOIN addresses a ON a.id = d.pickup_address_id
        WHERE ($3::text IS NULL OR a.city = $3) AND ${IN('r.created_at')}`,
      p,
    )
  )[0]!;

  // Collection time: first REQUESTED → COLLECTED (status_history), for donations collected in the period.
  const collection = (
    await db.query<{ mean: string | null; median: string | null; n: number }>(
      `SELECT avg(h) AS mean, percentile_cont(0.5) WITHIN GROUP (ORDER BY h) AS median, count(*)::int AS n
         FROM (SELECT extract(epoch FROM max(sh.created_at) FILTER (WHERE sh.to_status = 'COLLECTED')
                                       - min(sh.created_at) FILTER (WHERE sh.to_status = 'REQUESTED')) / 3600 AS h
                 ${SCOPE.replace('FROM donations d', "FROM donations d JOIN status_history sh ON sh.donation_id = d.id AND sh.to_status IN ('REQUESTED', 'COLLECTED')")}
                  AND ${IN('d.collected_at')}
                GROUP BY d.id) x
        WHERE h IS NOT NULL`,
      p,
    )
  )[0]!;

  // NGO response time and acceptance: each REQUESTED → ACCEPTED/REJECTED answer given in the period,
  // timed from the REQUESTED entry it answers.
  const response = (
    await db.query<{ mean: string | null; median: string | null; n: number; accepted: number; rejected: number }>(
      `SELECT avg(hours) AS mean, percentile_cont(0.5) WITHIN GROUP (ORDER BY hours) AS median, count(*)::int AS n,
              count(*) FILTER (WHERE to_status = 'ACCEPTED')::int AS accepted,
              count(*) FILTER (WHERE to_status = 'REJECTED')::int AS rejected
         FROM (SELECT h.to_status,
                      extract(epoch FROM h.created_at - (SELECT max(q.created_at) FROM status_history q
                                                          WHERE q.donation_id = h.donation_id AND q.to_status = 'REQUESTED'
                                                            AND q.created_at <= h.created_at)) / 3600 AS hours
                 FROM status_history h
                 JOIN donations d ON d.id = h.donation_id
                 LEFT JOIN addresses a ON a.id = d.pickup_address_id
                WHERE h.from_status = 'REQUESTED' AND h.to_status IN ('ACCEPTED', 'REJECTED')
                  AND ($3::text IS NULL OR a.city = $3) AND ${IN('h.created_at')}) x`,
      p,
    )
  )[0]!;

  const newDonors = (
    await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM users u
        WHERE u.role = 'donor' AND ${IN('u.created_at')}
          AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id AND a.city = $3))`,
      p,
    )
  )[0]!.n;

  const answered = response.accepted + response.rejected;
  return {
    donations: { created: counts.created, collected: counts.collected, distributed: counts.distributed },
    items: { created: counts.i_created, collected: counts.i_collected, distributed: counts.i_distributed },
    repeatDonationRate: { rate: repeat.donors ? num(repeat.repeaters / repeat.donors) : null, repeatDonors: repeat.repeaters, donors: repeat.donors },
    satisfaction: {
      average: num(ratings.avg),
      ratings: ratings.n,
      distribution: { '1': ratings.s1, '2': ratings.s2, '3': ratings.s3, '4': ratings.s4, '5': ratings.s5 },
    },
    collectionTimeHours: { mean: num(collection.mean), median: num(collection.median), donations: collection.n },
    responseTimeHours: { mean: num(response.mean), median: num(response.median), responses: response.n },
    acceptanceRate: { rate: answered ? num(response.accepted / answered) : null, accepted: response.accepted, rejected: response.rejected },
    newDonors,
  };
}

export async function kpis(db: Db, q: KpiQuery) {
  const range = { from: q.from, to: q.to };
  const prev = previousRange(range);
  const city = q.city ?? null;
  const totals = (
    await db.query<{ donors: number; verified: number; pending: number; rejected: number; suspended: number }>(
      `SELECT (SELECT count(*)::int FROM users u WHERE u.role = 'donor'
                 AND ($1::text IS NULL OR EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id AND a.city = $1))) AS donors,
              count(*) FILTER (WHERE verification_status = 'verified' AND NOT suspended)::int AS verified,
              count(*) FILTER (WHERE verification_status = 'pending')::int AS pending,
              count(*) FILTER (WHERE verification_status = 'rejected')::int AS rejected,
              count(*) FILTER (WHERE suspended)::int AS suspended
         FROM organizations o
        WHERE $1::text IS NULL OR o.city = $1 OR $1 = ANY (o.service_cities)`,
      [city],
    )
  )[0]!;
  return {
    period: { ...range, city, previous: prev },
    registered: {
      donors: totals.donors,
      ngos: { verified: totals.verified, pending: totals.pending, rejected: totals.rejected, suspended: totals.suspended },
    },
    current: await periodMetrics(db, range, city),
    previous: await periodMetrics(db, prev, city),
    generatedAt: new Date().toISOString(),
  };
}

export async function timeseries(db: Db, q: TimeseriesQuery) {
  const unit = q.interval;
  const col = q.metric === 'collected' ? 'd.collected_at' : q.metric === 'distributed' ? 'd.distributed_at' : 'd.created_at';
  const value = q.metric === 'items' ? `sum(${ITEMS})` : 'count(*)';
  const rows = await db.query<{ bucket: Date; value: number }>(
    `WITH buckets AS (
       SELECT generate_series(date_trunc('${unit}', $1::date::timestamp), date_trunc('${unit}', $2::date::timestamp), interval '1 ${unit}') AS bucket
     ),
     facts AS (
       SELECT date_trunc('${unit}', ${col} AT TIME ZONE 'Asia/Kolkata') AS bucket, ${value} AS value
         ${SCOPE} AND ${IN(col)}
        GROUP BY 1
     )
     SELECT b.bucket, COALESCE(f.value, 0)::int AS value FROM buckets b LEFT JOIN facts f ON f.bucket = b.bucket ORDER BY b.bucket`,
    [q.from, q.to, q.city ?? null],
  );
  return {
    metric: q.metric,
    interval: q.interval,
    points: rows.map((r) => ({ start: r.bucket.toISOString().slice(0, 10), value: r.value })),
  };
}

export async function breakdowns(db: Db, q: KpiQuery) {
  const p = [q.from, q.to, q.city ?? null];
  const byCategory = await db.query<{ name: string; items: number; donations: number }>(
    `SELECT COALESCE(par.name, c.name) AS name, sum(di.quantity)::int AS items, count(DISTINCT d.id)::int AS donations
       ${SCOPE.replace('FROM donations d', 'FROM donations d JOIN donation_items di ON di.donation_id = d.id JOIN categories c ON c.id = di.category_id LEFT JOIN categories par ON par.id = c.parent_id')}
        AND ${IN('d.created_at')}
      GROUP BY 1 ORDER BY items DESC`,
    p,
  );
  const bySubcategory = await db.query<{ name: string; parent: string | null; items: number }>(
    `SELECT c.name, par.name AS parent, sum(di.quantity)::int AS items
       ${SCOPE.replace('FROM donations d', 'FROM donations d JOIN donation_items di ON di.donation_id = d.id JOIN categories c ON c.id = di.category_id LEFT JOIN categories par ON par.id = c.parent_id')}
        AND ${IN('d.created_at')}
      GROUP BY c.name, par.name ORDER BY items DESC LIMIT 12`,
    p,
  );
  const byCity = await db.query<{ city: string; donations: number; items: number; distributed: number }>(
    `SELECT COALESCE(a.city, 'Unknown') AS city, count(*)::int AS donations, sum(${ITEMS_J})::int AS items,
            count(*) FILTER (WHERE d.status = 'DISTRIBUTED')::int AS distributed
       ${SCOPE_ITEMS} AND ${IN('d.created_at')}
      GROUP BY 1 ORDER BY donations DESC LIMIT 12`,
    p,
  );
  // Funnel over donations created in the period: how many ever reached each stage.
  const f = (
    await db.query<{ requested: number; accepted: number; scheduled: number; collected: number; distributed: number }>(
      // One pass: which later stages each donation ever reached (bool_or over its history).
      `SELECT count(*)::int AS requested,
              count(*) FILTER (WHERE acc)::int AS accepted, count(*) FILTER (WHERE sch)::int AS scheduled,
              count(*) FILTER (WHERE col)::int AS collected, count(*) FILTER (WHERE dis)::int AS distributed
         FROM (SELECT d.id, bool_or(h.to_status = 'ACCEPTED') AS acc, bool_or(h.to_status = 'SCHEDULED') AS sch,
                      bool_or(h.to_status = 'COLLECTED') AS col, bool_or(h.to_status = 'DISTRIBUTED') AS dis
                 ${SCOPE.replace('FROM donations d', "FROM donations d LEFT JOIN status_history h ON h.donation_id = d.id AND h.to_status IN ('ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED')")}
                  AND ${IN('d.created_at')}
                GROUP BY d.id) x`,
      p,
    )
  )[0]!;
  const stages = ['requested', 'accepted', 'scheduled', 'collected', 'distributed'] as const;
  const funnel = stages.map((s, i) => {
    const count = f[s];
    const prevCount = i === 0 ? count : f[stages[i - 1]!];
    return {
      stage: s,
      count,
      ofTotal: f.requested ? num(count / f.requested) : null,
      dropOff: i === 0 || !prevCount ? null : num(1 - count / prevCount),
    };
  });
  const topNgos = await db.query<{ id: string; name: string; city: string; distributed: number; items: number; avg_rating: string | null }>(
    `SELECT o.id, o.name, o.city, count(*)::int AS distributed, sum(${ITEMS})::int AS items,
            round(avg((SELECT score FROM ratings r WHERE r.donation_id = d.id)), 2) AS avg_rating
       ${SCOPE.replace('FROM donations d', 'FROM donations d JOIN organizations o ON o.id = d.org_id')}
        AND d.status = 'DISTRIBUTED' AND ${IN('d.distributed_at')}
      GROUP BY o.id ORDER BY distributed DESC, items DESC LIMIT 10`,
    p,
  );
  return {
    itemsByCategory: byCategory,
    itemsBySubcategory: bySubcategory,
    donationsByCity: byCity,
    funnel,
    topNgos: topNgos.map((n) => ({ id: n.id, name: n.name, city: n.city, distributed: n.distributed, items: n.items, avgRating: num(n.avg_rating) })),
  };
}
