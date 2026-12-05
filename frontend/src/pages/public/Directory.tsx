import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SearchIcon } from '../../components/icons';
import { NoResultsArt } from '../../components/illustrations';
import { OrgCard } from '../../components/OrgCard';
import { Alert, Button, EmptyState, Input, Pagination, Select, SkeletonCard } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { useDebounced, useDocumentTitle } from '../../hooks/useMisc';
import { orgTypeLabel, type CategoryNode, type Page, type PublicOrg } from '../../types';

const PAGE_SIZE = 9;

/** Public directory of verified organizations. Filters live in the URL so results are shareable. */
export function Directory() {
  useDocumentTitle('Find verified NGOs');
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const type = params.get('type') ?? '';
  const category = params.get('category') ?? '';

  // Text inputs update the URL after typing pauses.
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [city, setCity] = useState(params.get('city') ?? '');
  const debouncedSearch = useDebounced(search.trim());
  const debouncedCity = useDebounced(city.trim());

  function update(next: Record<string, string>, resetPage = true) {
    const merged = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) merged.set(k, v); else merged.delete(k);
    if (resetPage) merged.delete('page');
    setParams(merged, { replace: true });
  }

  useEffect(() => {
    if (debouncedSearch !== (params.get('search') ?? '') || debouncedCity !== (params.get('city') ?? '')) {
      update({ search: debouncedSearch, city: debouncedCity });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, debouncedCity]);

  const { data, loading, error, reload } = useFetch<Page<PublicOrg>>(
    `/organizations${qs({
      search: params.get('search'),
      city: params.get('city'),
      type,
      category,
      page,
      pageSize: PAGE_SIZE,
    })}`,
  );
  const categories = useFetch<{ categories: CategoryNode[] }>('/categories');
  const categoryOptions = useMemo(
    () =>
      (categories.data?.categories ?? []).flatMap((c) => [
        { value: String(c.id), label: `${c.name} (all)` },
        ...c.children.map((ch) => ({ value: String(ch.id), label: `  ${c.name} › ${ch.name}` })),
      ]),
    [categories.data],
  );

  const hasFilters = !!(params.get('search') || params.get('city') || type || category);
  const clearAll = () => {
    setSearch('');
    setCity('');
    setParams({}, { replace: true });
  };

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 lg:px-10 sm:py-14">
      <header className="max-w-2xl">
        <h1 className="text-3xl font-semibold sm:text-4xl">Find a verified organization</h1>
        <p className="mt-3 text-lg text-ink-700">
          Every organization listed here has been checked by our team. Search by city or by what you’d like to give.
        </p>
      </header>

      <section aria-label="Filters" className="mt-8 grid gap-4 rounded-3xl bg-cream-50 p-4 shadow-soft ring-1 ring-cream-300/70 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <Input
          label="Search"
          type="search"
          placeholder="Name or keyword"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leading={<SearchIcon size={20} />}
        />
        <Input label="City" placeholder="e.g. Bengaluru" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
        <Select
          label="Type"
          placeholder="All types"
          value={type}
          onChange={(e) => update({ type: e.target.value })}
          options={Object.entries(orgTypeLabel).map(([value, label]) => ({ value, label }))}
        />
        <Select label="They accept" placeholder="Any items" value={category} onChange={(e) => update({ category: e.target.value })} options={categoryOptions} />
      </section>

      <div className="mt-8" aria-live="polite" aria-busy={loading}>
        {error ? (
          <Alert title="We couldn’t load organizations.">
            {error.message}{' '}
            <button type="button" onClick={() => void reload()} className="font-semibold underline">
              Try again
            </button>
          </Alert>
        ) : loading && !data ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: 6 }, (_, i) => (
              <SkeletonCard key={i} lines={4} />
            ))}
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState
            illustration={<NoResultsArt />}
            title={hasFilters ? 'No organizations match those filters' : 'No verified organizations yet'}
            description={hasFilters ? 'Try another city, or clear the filters to see everyone.' : 'Check back soon. New organizations are being reviewed.'}
            action={hasFilters && <Button variant="secondary" onClick={clearAll}>Clear filters</Button>}
          />
        ) : data ? (
          <>
            <p className="mb-4 text-base text-ink-500">
              {data.total} {data.total === 1 ? 'organization' : 'organizations'}
              {hasFilters && (
                <>
                  {' · '}
                  <button type="button" onClick={clearAll} className="font-semibold text-forest-700 underline underline-offset-4">
                    Clear filters
                  </button>
                </>
              )}
            </p>
            <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {data.items.map((o) => (
                  <OrgCard key={o.id} org={o} />
                ))}
              </div>
            </div>
            <div className="mt-8">
              <Pagination
                page={data.page}
                totalPages={data.totalPages}
                onChange={(p) => {
                  update({ page: String(p) }, false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
