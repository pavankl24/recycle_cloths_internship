import { useMemo, useState } from 'react';
import { CheckIcon, GlobeIcon, PinIcon, ShieldIcon } from '../../../components/icons';
import { NoResultsArt } from '../../../components/illustrations';
import { Alert, Badge, Button, Card, Drawer, EmptyState, Input, Pagination, Select, SkeletonCard, Tabs, cx, tabPanelProps, useTabsId } from '../../../components/ui';
import { qs, useFetch } from '../../../hooks/useFetch';
import { useDebounced } from '../../../hooks/useMisc';
import { orgTypeLabel, type CategoryNode, type OrgSuggestion, type Page, type PublicOrg } from '../../../types';

export type ChosenOrg = PublicOrg & { matchReason?: string };

const serves = (o: PublicOrg, city: string) => o.city === city || o.serviceCities.includes(city);

/**
 * Step 3: choose a verified organization. "Recommended" ranks organizations
 * that can take this donation; "Browse all" reuses the public directory filters.
 */
export function ChooseNgoStep({
  donationId,
  pickupCity,
  categories,
  triedOrgIds,
  selected,
  onSelect,
  error,
}: {
  donationId: string;
  pickupCity: string;
  categories: CategoryNode[];
  /** Organizations this donation was already sent to (cannot be chosen again). */
  triedOrgIds: string[];
  selected: ChosenOrg | null;
  onSelect: (org: ChosenOrg) => void;
  error?: string;
}) {
  const tabsId = useTabsId();
  const [tab, setTab] = useState<'recommended' | 'browse'>('recommended');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState(pickupCity);
  const [page, setPage] = useState(1);
  const debouncedCity = useDebounced(city.trim());
  const [details, setDetails] = useState<ChosenOrg | null>(null);

  const suggestions = useFetch<{ city: string; organizations: OrgSuggestion[] }>(
    tab === 'recommended' ? `/organizations/suggest${qs({ donationId, type, category })}` : null,
  );
  const browse = useFetch<Page<PublicOrg>>(
    tab === 'browse' ? `/organizations${qs({ city: debouncedCity, type, category, page, pageSize: 8 })}` : null,
  );

  const categoryOptions = useMemo(
    () =>
      categories.flatMap((c) => [
        { value: String(c.id), label: `${c.name} (all)` },
        ...c.children.map((ch) => ({ value: String(ch.id), label: `${c.name} › ${ch.name}` })),
      ]),
    [categories],
  );

  const filters = (
    <div className={cx('grid gap-4 rounded-2xl bg-cream-50 p-4 ring-1 ring-cream-300/70', tab === 'browse' ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {tab === 'browse' && (
        <Input
          label="City"
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setPage(1);
          }}
          autoComplete="address-level2"
        />
      )}
      <Select
        label="Type"
        placeholder="All types"
        value={type}
        onChange={(e) => {
          setType(e.target.value);
          setPage(1);
        }}
        options={Object.entries(orgTypeLabel).map(([value, label]) => ({ value, label }))}
      />
      <Select
        label="They accept"
        placeholder="Any items"
        value={category}
        onChange={(e) => {
          setCategory(e.target.value);
          setPage(1);
        }}
        options={categoryOptions}
      />
    </div>
  );

  const renderList = (orgs: ChosenOrg[]) => (
    <ul className="grid gap-4 md:grid-cols-2">
      {orgs.map((o) => {
        const isSelected = selected?.id === o.id;
        const tried = triedOrgIds.includes(o.id);
        const available = serves(o, pickupCity) && !tried;
        return (
          <li key={o.id}>
            <Card className={cx('flex h-full flex-col', isSelected && 'ring-2 ring-forest-600')}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{orgTypeLabel[o.type]}</Badge>
                <Badge tone="success">
                  <ShieldIcon size={16} /> Verified
                </Badge>
              </div>
              <h3 className="mt-2 font-display text-xl font-semibold leading-snug">{o.name}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-base text-ink-500">
                <PinIcon size={18} /> {o.city}
                {o.serviceCities.filter((c) => c !== o.city).length > 0 && <> + {o.serviceCities.filter((c) => c !== o.city).length} more</>}
              </p>
              {o.matchReason ? (
                <p className="mt-3 rounded-xl bg-forest-50 px-3 py-2 text-base font-medium text-forest-800 ring-1 ring-inset ring-forest-100">
                  {o.matchReason}
                </p>
              ) : !available ? (
                <p className="mt-3 rounded-xl bg-cream-200 px-3 py-2 text-base text-ink-700">
                  {tried ? 'You already sent this donation here.' : `Doesn’t collect in ${pickupCity}.`}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Button
                  size="sm"
                  variant={isSelected ? 'primary' : 'secondary'}
                  icon={isSelected ? <CheckIcon size={18} /> : undefined}
                  onClick={() => onSelect(o)}
                  disabled={!available}
                  aria-pressed={isSelected}
                >
                  {isSelected ? 'Selected' : 'Choose'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDetails(o)}>
                  Details
                </Button>
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );

  const loadingGrid = (
    <div className="grid gap-4 md:grid-cols-2">
      <SkeletonCard lines={3} />
      <SkeletonCard lines={3} />
    </div>
  );

  return (
    <div className="space-y-5">
      <Tabs
        label="How to find an organization"
        idBase={tabsId}
        value={tab}
        onChange={setTab}
        items={[
          { id: 'recommended', label: 'Recommended' },
          { id: 'browse', label: 'Browse all' },
        ]}
      />
      <div {...tabPanelProps(tabsId, tab)} className="space-y-5 outline-none">
        {filters}
        {error && <Alert>{error}</Alert>}
        <div aria-live="polite">
          {tab === 'recommended' ? (
            suggestions.error ? (
              <Alert title="We couldn’t load recommendations.">{suggestions.error.message}</Alert>
            ) : suggestions.loading && !suggestions.data ? (
              loadingGrid
            ) : suggestions.data && suggestions.data.organizations.length === 0 ? (
              <EmptyState
                illustration={<NoResultsArt />}
                title={`No matches in ${pickupCity} yet`}
                description="No verified organization that collects there accepts these items right now. Try other filters, or browse all organizations."
                action={
                  <Button variant="secondary" onClick={() => setTab('browse')}>
                    Browse all
                  </Button>
                }
              />
            ) : suggestions.data ? (
              <>
                <p className="mb-3 text-base text-ink-500">
                  Ranked for you: based in {pickupCity} first, then by how many of your items they accept.
                </p>
                {renderList(suggestions.data.organizations)}
              </>
            ) : null
          ) : browse.error ? (
            <Alert title="We couldn’t load organizations.">{browse.error.message}</Alert>
          ) : browse.loading && !browse.data ? (
            loadingGrid
          ) : browse.data && browse.data.items.length === 0 ? (
            <EmptyState illustration={<NoResultsArt />} title="No organizations match" description="Try another city or clear the filters." />
          ) : browse.data ? (
            <>
              <p className="mb-3 text-base text-ink-500">You can only choose organizations that collect in {pickupCity}.</p>
              {renderList(browse.data.items)}
              <div className="mt-6">
                <Pagination page={browse.data.page} totalPages={browse.data.totalPages} onChange={setPage} />
              </div>
            </>
          ) : null}
        </div>
      </div>

      <OrgDrawer
        org={details}
        onClose={() => setDetails(null)}
        canChoose={!!details && serves(details, pickupCity) && !triedOrgIds.includes(details.id)}
        onChoose={(o) => {
          onSelect(o);
          setDetails(null);
        }}
      />
    </div>
  );
}

export function OrgDrawer({
  org,
  onClose,
  canChoose,
  onChoose,
}: {
  org: ChosenOrg | null;
  onClose: () => void;
  canChoose: boolean;
  onChoose: (o: ChosenOrg) => void;
}) {
  return (
    <Drawer
      open={org !== null}
      onClose={onClose}
      title={org?.name ?? ''}
      subtitle={org && `${orgTypeLabel[org.type]} · ${org.city}`}
      footer={
        org && (
          <>
            <Button variant="quiet" onClick={onClose}>
              Close
            </Button>
            <Button onClick={() => onChoose(org)} disabled={!canChoose}>
              Choose this organization
            </Button>
          </>
        )
      }
    >
      {org && (
        <div className="space-y-5">
          {org.matchReason && <p className="rounded-xl bg-forest-50 px-3 py-2 font-medium text-forest-800 ring-1 ring-inset ring-forest-100">{org.matchReason}</p>}
          {org.description && <p className="whitespace-pre-line text-base text-ink-700">{org.description}</p>}
          <section>
            <h3 className="mb-2 font-semibold">They accept</h3>
            <ul className="flex flex-wrap gap-1.5">
              {org.categories.map((c) => (
                <li key={c.id} className="rounded-full bg-cream-200 px-3 py-1 text-sm text-ink-700">
                  {c.name}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="mb-2 font-semibold">Collects in</h3>
            <p className="text-base text-ink-700">{[org.city, ...org.serviceCities.filter((c) => c !== org.city)].join(', ')}</p>
          </section>
          {org.website && (
            <a href={org.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-forest-700 underline underline-offset-4">
              <GlobeIcon /> Visit website <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
          <p className="text-sm text-ink-500">Your full address and phone number are shared with them only after they accept your donation.</p>
        </div>
      )}
    </Drawer>
  );
}
