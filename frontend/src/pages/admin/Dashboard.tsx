import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChartCard, ColumnChart, DataTable, Funnel, HBarChart } from '../../components/charts';
import { DocIcon } from '../../components/icons';
import { NoResultsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Button, Card, EmptyState, Input, Skeleton, cx, useToast } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { useDebounced, useDocumentTitle } from '../../hooks/useMisc';
import { apiDownload, ApiError } from '../../lib/api';
import type { Breakdowns, Kpis } from '../../types';

const fmt = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '—' : n.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);
const hours = (h: number | null) => (h === null ? '—' : h >= 48 ? `${fmt(h / 24, 1)} days` : `${fmt(h, 1)} h`);
const istDate = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/**
 * Admin KPI dashboard: the brief's KPIs with trend vs the previous period,
 * filters (date range, city), hand-built charts, print layout and CSV exports.
 */
export function Dashboard() {
  useDocumentTitle('Dashboard');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [city, setCity] = useState(params.get('city') ?? '');
  const debouncedCity = useDebounced(city.trim(), 500);
  const filters = { from: params.get('from') ?? '', to: params.get('to') ?? '', city: debouncedCity };
  const query = qs(filters);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };

  const k = useFetch<Kpis>(`/admin/kpis${query}`);
  const b = useFetch<Breakdowns>(`/admin/kpis/breakdowns${query}`);
  const long = k.data ? (new Date(k.data.period.to).getTime() - new Date(k.data.period.from).getTime()) / 86_400_000 > 190 : false;
  const ts = useFetch<{ points: { start: string; value: number }[] }>(`/admin/kpis/timeseries${qs({ ...filters, interval: long ? 'month' : 'week' })}`);
  const stats = useFetch<{ organizations: { pending: number } }>('/admin/stats');
  const [exporting, setExporting] = useState<string | null>(null);

  async function exportCsv(kind: 'donations' | 'organizations' | 'kpis') {
    setExporting(kind);
    try {
      await apiDownload(`/admin/reports/${kind}.csv${qs(kind === 'donations' ? { from: filters.from, to: filters.to, city: filters.city } : filters)}`, `${kind}.csv`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  }

  const c = k.data?.current;
  const p = k.data?.previous;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={k.data ? `${istDate(k.data.period.from)} – ${istDate(k.data.period.to)}${k.data.period.city ? ` · ${k.data.period.city}` : ' · All cities'}` : 'Platform KPIs'}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="secondary" onClick={() => window.print()}>
              Print report
            </Button>
          </div>
        }
      />

      <section aria-label="Filters" className="mb-6 grid gap-4 rounded-3xl bg-cream-50 p-4 shadow-soft ring-1 ring-cream-300/70 sm:grid-cols-3 sm:p-5 print:hidden">
        <Input label="From" type="date" value={filters.from || k.data?.period.from || ''} max={filters.to || undefined} onChange={(e) => set('from', e.target.value)} />
        <Input label="To" type="date" value={filters.to || k.data?.period.to || ''} min={filters.from || undefined} onChange={(e) => set('to', e.target.value)} />
        <Input label="City" placeholder="All cities" value={city} onChange={(e) => setCity(e.target.value)} hint="Pickup city, e.g. Bengaluru" />
      </section>

      {k.error ? (
        <Alert title="We couldn’t load the KPIs.">{k.error.message}</Alert>
      ) : !k.data || !c || !p ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading KPIs">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div aria-busy={k.loading} className={cx('transition-opacity', k.loading && 'opacity-60')}>
          {stats.data && stats.data.organizations.pending > 0 && (
            <Alert tone="warning" className="mb-5 print:hidden">
              {stats.data.organizations.pending} organization{stats.data.organizations.pending === 1 ? '' : 's'} waiting for verification.{' '}
              <Link to="/admin/verifications" className="font-semibold underline">
                Review now
              </Link>
            </Alert>
          )}

          <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Registered donors" value={fmt(k.data.registered.donors)} sub={`${fmt(c.newDonors)} new in this period`} now={c.newDonors} before={p.newDonors} />
            <Stat
              label="Registered NGOs"
              value={fmt(k.data.registered.ngos.verified)}
              sub={`verified · ${k.data.registered.ngos.pending} pending · ${k.data.registered.ngos.suspended} suspended`}
            />
            <Stat label="Donations created" value={fmt(c.donations.created)} sub={`${fmt(c.items.created)} items`} now={c.donations.created} before={p.donations.created} />
            <Stat label="Collected" value={fmt(c.donations.collected)} sub={`${fmt(c.items.collected)} items`} now={c.donations.collected} before={p.donations.collected} />
            <Stat label="Distributed" value={fmt(c.donations.distributed)} sub={`${fmt(c.items.distributed)} items reached people`} now={c.donations.distributed} before={p.donations.distributed} />
            <Stat
              label="Repeat donation rate"
              value={pct(c.repeatDonationRate.rate)}
              sub={`${c.repeatDonationRate.repeatDonors} of ${c.repeatDonationRate.donors} donors gave 2+ times`}
              now={c.repeatDonationRate.rate}
              before={p.repeatDonationRate.rate}
            />
            <Stat
              label="Average satisfaction"
              value={c.satisfaction.average === null ? '—' : `${fmt(c.satisfaction.average, 2)} / 5`}
              sub={`${c.satisfaction.ratings} ratings`}
              now={c.satisfaction.average}
              before={p.satisfaction.average}
            />
            <Stat
              label="Collection time (median)"
              value={hours(c.collectionTimeHours.median)}
              sub={`mean ${hours(c.collectionTimeHours.mean)} · request → collected`}
              now={c.collectionTimeHours.median}
              before={p.collectionTimeHours.median}
              lowerIsBetter
            />
            <Stat
              label="NGO response time (median)"
              value={hours(c.responseTimeHours.median)}
              sub={`mean ${hours(c.responseTimeHours.mean)} · ${c.responseTimeHours.responses} answers`}
              now={c.responseTimeHours.median}
              before={p.responseTimeHours.median}
              lowerIsBetter
            />
            <Stat
              label="Acceptance rate"
              value={pct(c.acceptanceRate.rate)}
              sub={`${c.acceptanceRate.accepted} accepted · ${c.acceptanceRate.rejected} declined`}
              now={c.acceptanceRate.rate}
              before={p.acceptanceRate.rate}
            />
          </section>
          <p className="mt-2 text-sm text-ink-500">
            Trends compare with {istDate(k.data.period.previous.from)} – {istDate(k.data.period.previous.to)}.
          </p>

          {c.donations.created === 0 && c.donations.distributed === 0 ? (
            <EmptyState
              className="mt-8"
              illustration={<NoResultsArt />}
              title="No donations in this period"
              description="Try a longer date range or another city. To try the dashboard with sample data, run “npm run db:demo”."
            />
          ) : (
            <div className="mt-8 grid gap-5 lg:grid-cols-2 print:block print:space-y-4">
              <ChartCard
                className="lg:col-span-2"
                title="Donations over time"
                description={`Donations created per ${long ? 'month' : 'week'}`}
                table={{ head: [long ? 'Month' : 'Week starting', 'Donations'], rows: (ts.data?.points ?? []).map((x) => [x.start, x.value]) }}
              >
                {ts.data ? (
                  <ColumnChart label="Donations created" points={ts.data.points.map((x) => ({ label: shortDate(x.start, long), value: x.value }))} />
                ) : (
                  <Skeleton className="h-48 w-full" />
                )}
              </ChartCard>

              {b.data && (
                <>
                  <ChartCard
                    title="Funnel"
                    description="Donations created in the period, by the furthest stage they reached"
                    table={{ head: ['Stage', 'Donations', 'Of requested', 'Drop-off'], rows: b.data.funnel.map((s) => [s.stage, s.count, pct(s.ofTotal), pct(s.dropOff)]) }}
                  >
                    <Funnel stages={b.data.funnel} />
                  </ChartCard>
                  <ChartCard
                    title="Rating distribution"
                    description={`${c.satisfaction.ratings} ratings in the period`}
                    table={{ head: ['Stars', 'Ratings'], rows: (['5', '4', '3', '2', '1'] as const).map((s) => [s, c.satisfaction.distribution[s]]) }}
                  >
                    <HBarChart tone="saffron" rows={(['5', '4', '3', '2', '1'] as const).map((s) => ({ label: `${s} ★`, value: c.satisfaction.distribution[s] }))} />
                  </ChartCard>
                  <ChartCard
                    title="Items by category"
                    description="Items in donations created in the period"
                    table={{ head: ['Category', 'Items', 'Donations'], rows: b.data.itemsByCategory.map((r) => [r.name, r.items, r.donations]) }}
                  >
                    <HBarChart rows={b.data.itemsBySubcategory.slice(0, 8).map((r) => ({ label: r.parent ? `${r.parent} › ${r.name}` : r.name, value: r.items }))} suffix=" items" />
                  </ChartCard>
                  <ChartCard
                    title="Donations by city"
                    description="Pickup city of donations created in the period"
                    table={{ head: ['City', 'Donations', 'Items', 'Distributed'], rows: b.data.donationsByCity.map((r) => [r.city, r.donations, r.items, r.distributed]) }}
                  >
                    <HBarChart tone="terracotta" rows={b.data.donationsByCity.slice(0, 8).map((r) => ({ label: r.city, value: r.donations, detail: `${r.distributed} distributed` }))} />
                  </ChartCard>
                  <Card className="lg:col-span-2">
                    <h2 className="font-display text-xl font-semibold">NGO leaderboard</h2>
                    <p className="mt-0.5 text-sm text-ink-500">By donations distributed in the period</p>
                    {b.data.topNgos.length ? (
                      <DataTable
                        head={['#', 'Organization', 'City', 'Distributed', 'Items', 'Avg rating']}
                        rows={b.data.topNgos.map((n, i) => [i + 1, n.name, n.city, n.distributed, n.items, n.avgRating === null ? '—' : `${n.avgRating} ★`])}
                      />
                    ) : (
                      <p className="mt-3 text-base text-ink-500">No distributions in this period yet.</p>
                    )}
                  </Card>
                </>
              )}
            </div>
          )}

          <section aria-label="Exports" className="mt-8 flex flex-wrap items-center gap-2 print:hidden">
            <span className="mr-1 text-base font-semibold">Export CSV:</span>
            {(['kpis', 'donations', 'organizations'] as const).map((kind) => (
              <Button key={kind} size="sm" variant="secondary" icon={<DocIcon size={18} />} loading={exporting === kind} onClick={() => void exportCsv(kind)}>
                {kind === 'kpis' ? 'KPIs' : kind === 'donations' ? 'Donations' : 'Organizations'}
              </Button>
            ))}
          </section>
          <p className="mt-6 hidden text-xs text-ink-500 print:block">Generated {new Date(k.data.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · Donate &amp; Reuse</p>
        </div>
      )}
    </>
  );
}

const shortDate = (d: string, month: boolean) =>
  new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', month ? { month: 'short', year: '2-digit', timeZone: 'Asia/Kolkata' } : { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

function Stat({
  label,
  value,
  sub,
  now,
  before,
  lowerIsBetter,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  now?: number | null;
  before?: number | null;
  lowerIsBetter?: boolean;
}) {
  let trend: ReactNode = null;
  if (now !== undefined && before !== undefined && now !== null && before !== null) {
    if (before === 0 && now === 0) trend = <span className="text-ink-500">No change</span>;
    else if (before === 0) trend = <span className="text-ink-500">New this period</span>;
    else {
      const change = (now - before) / before;
      const up = change > 0;
      const good = change === 0 ? null : lowerIsBetter ? !up : up;
      trend = (
        <span className={cx('font-semibold', good === null ? 'text-ink-500' : good ? 'text-forest-700' : 'text-danger-700')}>
          <span aria-hidden>{change === 0 ? '→' : up ? '▲' : '▼'}</span> {Math.abs(Math.round(change * 100))}%
          <span className="sr-only"> {up ? 'higher' : 'lower'} than the previous period</span>
        </span>
      );
    }
  }
  return (
    <div className="break-inside-avoid rounded-2xl bg-cream-50 p-5 shadow-soft ring-1 ring-cream-300/70">
      <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-700">
        {trend}
        {sub && <span className="text-ink-500">{sub}</span>}
      </p>
    </div>
  );
}
