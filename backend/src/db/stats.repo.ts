import type { Db } from './client';

/** Public impact numbers for the landing page. Only aggregate counts, no personal data. */
export async function publicStats(db: Db) {
  const rows = await db.query<{ verified_orgs: number; donors: number; cities: number; items_donated: number }>(
    `SELECT
       (SELECT count(*) FROM organizations WHERE verification_status = 'verified' AND NOT suspended)::int AS verified_orgs,
       (SELECT count(*) FROM users WHERE role = 'donor' AND status = 'active')::int AS donors,
       (SELECT count(DISTINCT c) FROM organizations o, unnest(o.service_cities || o.city) AS c
         WHERE o.verification_status = 'verified' AND NOT o.suspended)::int AS cities,
       (SELECT COALESCE(sum(di.quantity), 0) FROM donation_items di
          JOIN donations d ON d.id = di.donation_id
         WHERE d.status IN ('COLLECTED', 'DISTRIBUTED'))::int AS items_donated`,
  );
  const r = rows[0]!;
  return { verifiedOrganizations: r.verified_orgs, donors: r.donors, cities: r.cities, itemsDonated: r.items_donated };
}

/** Admin dashboard counts. */
export async function adminStats(db: Db) {
  const rows = await db.query<{
    pending: number;
    verified: number;
    rejected: number;
    suspended: number;
    donors: number;
    ngo_accounts: number;
    without_profile: number;
  }>(
    `SELECT
       count(*) FILTER (WHERE o.verification_status = 'pending')::int  AS pending,
       count(*) FILTER (WHERE o.verification_status = 'verified')::int AS verified,
       count(*) FILTER (WHERE o.verification_status = 'rejected')::int AS rejected,
       count(*) FILTER (WHERE o.suspended)::int AS suspended,
       (SELECT count(*) FROM users WHERE role = 'donor')::int AS donors,
       (SELECT count(*) FROM users WHERE role = 'ngo')::int AS ngo_accounts,
       (SELECT count(*) FROM users u WHERE u.role = 'ngo'
           AND NOT EXISTS (SELECT 1 FROM organizations x WHERE x.user_id = u.id))::int AS without_profile
     FROM organizations o`,
  );
  const r = rows[0]!;
  return {
    organizations: { pending: r.pending, verified: r.verified, rejected: r.rejected, suspended: r.suspended },
    donors: r.donors,
    ngoAccounts: r.ngo_accounts,
    ngoAccountsWithoutProfile: r.without_profile,
  };
}
