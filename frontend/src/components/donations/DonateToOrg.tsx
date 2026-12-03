import { useAuth } from '../../auth/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import type { Address, PublicOrg } from '../../types';
import { CheckIcon, GiftIcon, PinIcon } from '../icons';
import { ButtonLink, Card, Skeleton } from '../ui';

/** An organization picks up in its home city and its service cities. */
export const servesCity = (org: Pick<PublicOrg, 'city' | 'serviceCities'>, city: string) =>
  org.city === city || org.serviceCities.includes(city);

/**
 * "Donate to this organization" card for the public organization page.
 * For a signed-in donor it checks which saved addresses the organization
 * collects from, then opens the donate wizard with this organization (and a
 * reachable address) chosen.
 */
export function DonateToOrg({ org }: { org: PublicOrg }) {
  const { user } = useAuth();
  const here = `/organizations/${org.id}`;
  const cities = [org.city, ...org.serviceCities.filter((c) => c !== org.city)];

  return (
    <Card tone="forest">
      <p className="font-display text-xl font-semibold">Donate to {org.name}</p>
      {user?.role === 'donor' ? (
        <DonorReach org={org} cities={cities} />
      ) : user ? (
        <p className="mt-2 text-base text-ink-700">Donor accounts can send items to this organization.</p>
      ) : (
        <>
          <p className="mt-2 text-base text-ink-700">
            Free doorstep pickup in {cities.join(', ')}. Sign up or log in as a donor to send your items here.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <ButtonLink to="/register?role=donor" state={{ from: here }} className="w-full">
              Sign up to donate
            </ButtonLink>
            <ButtonLink to="/login" state={{ from: here }} variant="secondary" className="w-full">
              I already have an account
            </ButtonLink>
          </div>
        </>
      )}
    </Card>
  );
}

function DonorReach({ org, cities }: { org: PublicOrg; cities: string[] }) {
  const { data, loading } = useFetch<{ addresses: Address[] }>('/addresses');
  const addresses = data?.addresses ?? [];
  const reachable = addresses.filter((a) => servesCity(org, a.city));
  // Prefer the default address when it's reachable.
  const best = reachable.find((a) => a.isDefault) ?? reachable[0];

  if (loading && !data) {
    return (
      <div className="mt-3 space-y-2" role="status" aria-label="Checking your addresses">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    );
  }

  if (addresses.length === 0) {
    return (
      <>
        <p className="mt-2 text-base text-ink-700">
          They pick up in {cities.join(', ')}. Add the address you’d like them to collect from first.
        </p>
        <ButtonLink to="/donor/addresses" className="mt-4 w-full" icon={<PinIcon size={20} />}>
          Add a pickup address
        </ButtonLink>
      </>
    );
  }

  if (!best) {
    const yourCities = [...new Set(addresses.map((a) => a.city))];
    return (
      <>
        <p className="mt-2 text-base text-ink-700">
          {org.name} picks up only in <strong>{cities.join(', ')}</strong>. Your saved {addresses.length === 1 ? 'address is' : 'addresses are'} in{' '}
          <strong>{yourCities.join(', ')}</strong>.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <ButtonLink to={`/organizations?city=${encodeURIComponent(yourCities[0]!)}`} className="w-full">
            Find NGOs in {yourCities[0]}
          </ButtonLink>
          <ButtonLink to="/donor/addresses" variant="secondary" className="w-full">
            Add an address in {org.city}
          </ButtonLink>
        </div>
      </>
    );
  }

  return (
    <>
      <ul className="mt-3 space-y-1.5">
        {reachable.map((a) => (
          <li key={a.id} className="flex gap-2 text-base text-ink-700">
            <CheckIcon size={20} className="mt-0.5 shrink-0 text-forest-700" />
            <span>
              They pick up from your <strong>{a.label}</strong> address in {a.city}
              {a.isDefault && ' (default)'}
            </span>
          </li>
        ))}
      </ul>
      {reachable.length < addresses.length && (
        <p className="mt-2 text-sm text-ink-500">
          Not from {[...new Set(addresses.filter((a) => !servesCity(org, a.city)).map((a) => a.city))].join(', ')}.
        </p>
      )}
      <ButtonLink to={`/donor/donate?org=${org.id}&address=${best.id}`} className="mt-4 w-full" size="lg" icon={<GiftIcon size={20} />}>
        Donate to {org.name}
      </ButtonLink>
      {org.categories.length > 0 && (
        <p className="mt-2 text-sm text-ink-700">They accept: {org.categories.map((c) => c.name).join(', ')}.</p>
      )}
    </>
  );
}
