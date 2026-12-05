import { useRef, type ReactNode } from 'react';
import { CheckIcon, ShieldIcon } from '../../components/icons';
import { HeroIllustration, StepDelivered, StepListItems, StepSchedulePickup, TrustArt } from '../../components/illustrations';
import { OrgCard } from '../../components/OrgCard';
import { ButtonLink, Skeleton, SkeletonCard } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import { gsap, MOTION_OK, useCountUp, useGSAP, useReveal } from '../../lib/motion';
import type { Page, PublicOrg } from '../../types';

interface PublicStats {
  verifiedOrganizations: number;
  donors: number;
  cities: number;
  itemsDonated: number;
}

export function Landing() {
  useDocumentTitle('Give your things a second life');
  return (
    <>
      <Hero />
      <ImpactStrip />
      <HowItWorks />
      <Trust />
      <FeaturedOrgs />
      <FinalCta />
    </>
  );
}

function Hero() {
  const scope = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // Text lines rise in one after another, then the illustration settles and floats gently.
        // Fades start at 1% opacity, not 0: browsers skip fully transparent text when timing
        // Largest Contentful Paint, so a 0 start would report the hero as painted late.
        gsap
          .timeline()
          .from('[data-hero-text] > *', { opacity: 0.01, y: 24, duration: 0.6, stagger: 0.09 })
          .from('[data-hero-art]', { opacity: 0.01, scale: 0.94, y: 16, duration: 0.8 }, 0.15)
          .to('[data-hero-art]', { y: -10, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 });
      });
      return () => mm.revert();
    },
    { scope },
  );
  return (
    <section ref={scope} className="paper overflow-hidden">
      <div className="mx-auto grid max-w-page items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:px-10 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pb-20">
        <div data-hero-text>
          <p className="inline-flex items-center gap-2 rounded-full bg-cream-50 px-3.5 py-1.5 text-sm font-semibold text-forest-800 shadow-soft ring-1 ring-forest-100">
            {/* "Live" dot: a soft ripple; stays still when the visitor prefers reduced motion. */}
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full rounded-full bg-terracotta-500 opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-terracotta-500" />
            </span>{' '}
            Free doorstep pickup · Verified NGOs only
          </p>
          <h1 className="mt-5 text-3xl font-semibold leading-[1.1] sm:text-4xl lg:text-5xl">
            Give your unused things a <em className="font-semibold text-forest-700 not-italic">second home</em>.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-700 sm:text-xl">
            Clothes your children outgrew, the extra pressure cooker, warm blankets. List them in minutes and a verified NGO,
            orphanage or family in need near you will collect them from your door.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to="/register?role=donor" size="lg">
              Donate items
            </ButtonLink>
            <ButtonLink to="/register?role=ngo" size="lg" variant="secondary">
              Register your NGO
            </ButtonLink>
          </div>
          <ul className="mt-8 grid gap-2 text-base text-ink-700 sm:grid-cols-3">
            {['No payments, ever', 'Pickup from home', 'Every NGO checked'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded-full bg-forest-100 text-forest-700">
                  <CheckIcon size={16} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div data-hero-art className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div className="absolute inset-6 -z-0 rounded-[2.5rem] bg-forest-100/60 blur-2xl" aria-hidden />
          <HeroIllustration className="relative h-auto w-full drop-shadow-sm" />
        </div>
      </div>
    </section>
  );
}

function Counter({ value, label, loading, fallback }: { value: number | null; label: string; loading: boolean; fallback?: string }) {
  const { ref, value: shown } = useCountUp<HTMLParagraphElement>(value);
  return (
    <div className="px-2 text-center">
      <p className="font-display text-4xl font-semibold text-white tabular-nums sm:text-5xl" ref={ref}>
        {loading ? (
          <Skeleton className="mx-auto h-11 w-20 opacity-30" />
        ) : value === null || value === 0 ? (
          <span className="text-2xl sm:text-3xl">{fallback ?? '—'}</span>
        ) : (
          shown.toLocaleString('en-IN')
        )}
      </p>
      <p className="mt-1 text-base text-forest-100">{label}</p>
    </div>
  );
}

function ImpactStrip() {
  const { data, loading, error } = useFetch<PublicStats>('/stats/public');
  // Graceful fallback: if stats can't load, show a short message instead of zeros.
  if (error) {
    return (
      <section aria-label="Our impact" className="bg-forest-800">
        <p className="mx-auto max-w-page px-4 py-8 text-center text-lg text-forest-100 sm:px-6 lg:px-10">
          A growing community of donors and verified organizations across India.
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Our impact" className="relative overflow-hidden bg-forest-800">
      <div className="absolute -left-20 -top-24 size-72 rounded-full bg-forest-600/40 blur-2xl" aria-hidden />
      <div className="relative mx-auto grid max-w-page grid-cols-2 gap-y-8 px-4 py-10 sm:px-6 lg:px-10 lg:grid-cols-4">
        <Counter value={data?.verifiedOrganizations ?? null} label="Verified organizations" loading={loading} />
        <Counter value={data?.donors ?? null} label="Donors joined" loading={loading} />
        <Counter value={data?.cities ?? null} label="Cities served" loading={loading} />
        <Counter value={data?.itemsDonated ?? null} label="Items given" loading={loading} fallback="Be the first" />
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps: { art: ReactNode; title: string; text: string }[] = [
    { art: <StepListItems />, title: 'List what you’d like to give', text: 'Add clothes, kitchenware, books or toys. A quick note on condition is all we need.' },
    { art: <StepSchedulePickup />, title: 'Choose an NGO & a pickup time', text: 'Pick a verified organization near you and a time that suits you.' },
    { art: <StepDelivered />, title: 'They collect it from your door', text: 'The organization picks up your donation and gets it to people who need it.' },
  ];
  const ref = useReveal<HTMLElement>();
  return (
    <section ref={ref} id="how" aria-labelledby="how-title" className="mx-auto max-w-page scroll-mt-24 px-4 py-16 sm:px-6 lg:px-10 sm:py-20">
      <p data-reveal className="text-center text-base font-semibold uppercase tracking-wider text-terracotta-700">How it works</p>
      <h2 data-reveal id="how-title" className="mt-2 text-center text-2xl font-semibold sm:text-3xl">
        Three simple steps
      </h2>
      <ol className="mt-10 grid gap-6 md:grid-cols-3">
        {steps.map((s, i) => (
          <li data-reveal key={s.title} className="rounded-3xl bg-cream-50 p-6 shadow-soft ring-1 ring-cream-300/70">
            <div className="rounded-2xl bg-cream-100 p-2">{s.art}</div>
            <p className="mt-5 flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-terracotta-600 font-display text-lg font-semibold text-white">
                {i + 1}
              </span>
              <span className="font-display text-xl font-semibold leading-snug">{s.title}</span>
            </p>
            <p className="mt-2 text-base text-ink-700">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Trust() {
  const points = [
    { title: 'Government ID check', text: 'NGOs and orphanages give their NGO Darpan ID (from NITI Aayog), which our team checks before approval.' },
    { title: 'A person reviews every profile', text: 'Our team reads the details and documents before an organization appears to donors.' },
    { title: 'Ongoing accountability', text: 'If something changes or doesn’t look right, verification is paused until it is fixed.' },
  ];
  const ref = useReveal<HTMLElement>();
  return (
    <section ref={ref} id="trust" aria-labelledby="trust-title" className="scroll-mt-24 bg-cream-200/60">
      <div className="mx-auto grid max-w-page items-center gap-10 px-4 py-16 sm:px-6 lg:px-10 lg:grid-cols-2 lg:py-20">
        <div data-reveal className="mx-auto w-full max-w-md lg:order-2">
          <TrustArt />
        </div>
        <div>
          <p className="text-base font-semibold uppercase tracking-wider text-terracotta-700">Why you can trust it</p>
          <h2 data-reveal id="trust-title" className="mt-2 text-2xl font-semibold sm:text-3xl">
            Only verified organizations can receive donations
          </h2>
          <ul className="mt-8 space-y-5">
            {points.map((p) => (
              <li data-reveal key={p.title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-forest-700 text-white">
                  <ShieldIcon />
                </span>
                <span>
                  <span className="block font-display text-xl font-semibold">{p.title}</span>
                  <span className="mt-1 block text-base text-ink-700">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <ButtonLink to="/organizations" variant="secondary" className="mt-8">
            Browse verified organizations
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

function FeaturedOrgs() {
  const { data, loading, error } = useFetch<Page<PublicOrg>>('/organizations?pageSize=3');
  const ref = useReveal<HTMLElement>([loading], '[data-reveal], [data-reveal-grid] > *');
  if (error || (!loading && !data?.items.length)) return null;
  return (
    <section ref={ref} aria-labelledby="featured-title" className="mx-auto max-w-page px-4 py-16 sm:px-6 lg:px-10 sm:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-base font-semibold uppercase tracking-wider text-terracotta-700">Near you</p>
          <h2 id="featured-title" className="mt-2 text-2xl font-semibold sm:text-3xl">
            Organizations ready to receive
          </h2>
        </div>
        <ButtonLink to="/organizations" variant="ghost">
          See all →
        </ButtonLink>
      </div>
      <div data-reveal-grid className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? [0, 1, 2].map((i) => <SkeletonCard key={i} lines={4} />) : data!.items.map((o) => <OrgCard key={o.id} org={o} />)}
      </div>
    </section>
  );
}

function FinalCta() {
  const ref = useReveal<HTMLElement>();
  return (
    <section ref={ref} className="mx-auto max-w-page px-4 sm:px-6 lg:px-10">
      <div data-reveal className="relative overflow-hidden rounded-[2rem] bg-terracotta-600 px-6 py-12 text-center sm:px-12 sm:py-16">
        <div className="absolute -right-16 -top-16 size-64 rounded-full bg-saffron-400/30" aria-hidden />
        <div className="absolute -bottom-24 -left-10 size-72 rounded-full bg-terracotta-700/40" aria-hidden />
        <h2 className="relative text-2xl font-semibold text-white sm:text-3xl">That cupboard full of “someday” could help someone today.</h2>
        <p className="relative mx-auto mt-4 max-w-xl text-lg text-white">It takes about two minutes to sign up. Pickup is free.</p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <ButtonLink to="/register?role=donor" size="lg" className="!bg-cream-50 !text-terracotta-700 hover:!bg-white">
            Start donating
          </ButtonLink>
          <ButtonLink to="/register?role=ngo" size="lg" variant="ghost" className="!text-white ring-2 ring-inset ring-white/60 hover:bg-white/10">
            I run an NGO
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
