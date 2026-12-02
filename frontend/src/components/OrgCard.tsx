import { Link } from 'react-router';
import { orgTypeLabel, type PublicOrg } from '../types';
import { ChevronRightIcon, PinIcon, ShieldIcon } from './icons';
import { Badge, Card } from './ui';

/** Public organization summary used on the landing page and in the directory. */
export function OrgCard({ org }: { org: PublicOrg }) {
  const extraCities = org.serviceCities.filter((c) => c !== org.city);
  const topCategories = org.categories.slice(0, 3);
  return (
    <Card interactive padding="none" className="group relative flex h-full flex-col">
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{orgTypeLabel[org.type]}</Badge>
          <Badge tone="success">
            <ShieldIcon size={16} /> Verified
          </Badge>
        </div>
        <h3 className="mt-3 font-display text-xl font-semibold leading-snug">
          {/* Whole card is clickable via this stretched link. */}
          <Link to={`/organizations/${org.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none group-has-[:focus-visible]:underline">
            {org.name}
          </Link>
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-base text-ink-500">
          <PinIcon size={18} />
          {org.city}
          {extraCities.length > 0 && <span> + {extraCities.length} more</span>}
        </p>
        {org.description && <p className="mt-3 line-clamp-3 text-base text-ink-700">{org.description}</p>}
        {topCategories.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Accepts">
            {topCategories.map((c) => (
              <li key={c.id} className="rounded-full bg-cream-200 px-2.5 py-0.5 text-sm text-ink-700">
                {c.name}
              </li>
            ))}
            {org.categories.length > 3 && (
              <li className="rounded-full px-1 py-0.5 text-sm text-ink-500">+{org.categories.length - 3}</li>
            )}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-cream-300/70 px-5 py-3 text-base font-semibold text-forest-700">
        View details
        <ChevronRightIcon size={20} className="transition-transform duration-200 group-hover:translate-x-1" />
      </div>
    </Card>
  );
}
