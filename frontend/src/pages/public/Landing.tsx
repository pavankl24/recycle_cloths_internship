import { useRef, type ReactNode } from 'react';
import { CheckIcon, ShieldIcon } from '../../components/icons';
import { HeroIllustration, useHeroScene, StepDelivered, StepListItems, StepSchedulePickup, TrustArt } from '../../components/illustrations';
import { OrgCard } from '../../components/OrgCard';
import { ButtonLink, Skeleton, SkeletonCard } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import { gsap, HOVER_OK, MOTION_OK, SplitText, useCountUp, useGSAP, useMagnetic, useReveal, useTilt } from '../../lib/motion';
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
  const magnetic = useMagnetic<HTMLDivElement>();
  // The illustration's own life: entrance, idle loops, hover and click interactions.
  const scene = useHeroScene<HTMLDivElement>(0.6);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // Headline: each word rises out of its own mask, one after another.
        // (SplitText keeps an aria-label with the full sentence for screen readers.)
        const split = SplitText.create('[data-hero-title]', { type: 'words', mask: 'words' });
        const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
        tl.from('[data-hero-badge]', { scale: 0.6, autoAlpha: 0, duration: 0.7, ease: 'back.out(2)' })
          .from(split.words, { yPercent: 110, rotation: 6, duration: 1, stagger: 0.06 }, 0.1)
          // Fades start at 1% opacity, not 0: browsers skip fully transparent text when timing
          // Largest Contentful Paint, so a 0 start would report the page as painted late.
          .from('[data-hero-lead]', { opacity: 0.01, y: 30, duration: 0.9 }, 0.45)
          .from('[data-hero-cta] > *', { scale: 0.7, autoAlpha: 0, duration: 0.8, stagger: 0.1, ease: 'back.out(2.2)' }, 0.6)
          .from('[data-hero-points] li', { x: -30, autoAlpha: 0, duration: 0.7, stagger: 0.08 }, 0.75)
          // Illustration pops in (its own parts animate via useHeroScene).
          .from('[data-hero-art]', { opacity: 0.01, scale: 0.85, rotation: -3, duration: 1.2, ease: 'elastic.out(1, 0.7)' }, 0.2);

        // Background orbs drift slowly on their own...
        gsap.utils.toArray<HTMLElement>('[data-orb]').forEach((orb, i) => {
          gsap.to(orb, { x: gsap.utils.random(-60, 60), y: gsap.utils.random(-40, 40), scale: gsap.utils.random(0.9, 1.2), duration: gsap.utils.random(6, 10), ease: 'sine.inOut', yoyo: true, repeat: -1, delay: i * 0.5 });
        });

        // ...and the whole hero scene parallaxes away as the visitor scrolls down.
        gsap.to('[data-hero-art]', { yPercent: 18, ease: 'none', scrollTrigger: { trigger: scope.current, start: 'top top', end: 'bottom top', scrub: true } });
        gsap.to('[data-hero-text]', { yPercent: -8, autoAlpha: 0.3, ease: 'none', scrollTrigger: { trigger: scope.current, start: 'top top', end: 'bottom top', scrub: true } });

        return () => split.revert();
      });

      // Mouse parallax (pointer devices only): orbs and illustration follow the cursor at different depths.
      mm.add(HOVER_OK, () => {
        const layers = gsap.utils.toArray<HTMLElement>('[data-depth]').map((el) => ({
          depth: Number(el.dataset.depth),
          x: gsap.quickTo(el, 'x', { duration: 1, ease: 'power3.out' }),
          y: gsap.quickTo(el, 'y', { duration: 1, ease: 'power3.out' }),
        }));
        const move = (e: PointerEvent) => {
          const nx = e.clientX / window.innerWidth - 0.5;
          const ny = e.clientY / window.innerHeight - 0.5;
          layers.forEach((l) => {
            l.x(nx * l.depth);
            l.y(ny * l.depth);
          });
        };
        window.addEventListener('pointermove', move);
        return () => window.removeEventListener('pointermove', move);
      });
      return () => mm.revert();
    },
    { scope },
  );

  return (
    <section ref={scope} className="paper relative overflow-hidden">
      {/* Gradient orbs (decoration) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div data-depth="-40" className="absolute -left-24 -top-24">
          <div data-orb className="size-96 rounded-full bg-brand-400/30 blur-3xl" />
        </div>
        <div data-depth="60" className="absolute right-[-6rem] top-10">
          <div data-orb className="size-[28rem] rounded-full bg-indigo-400/25 blur-3xl" />
        </div>
        <div data-depth="-25" className="absolute bottom-[-8rem] left-1/3">
          <div data-orb className="size-80 rounded-full bg-aqua-300/30 blur-3xl" />
        </div>
      </div>

      <div className="relative mx-auto grid max-w-page items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:px-10 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pb-24">
        <div data-hero-text>
          <p
            data-hero-badge
            className="inline-flex items-center gap-2 rounded-full bg-mist-50/90 px-3.5 py-1.5 text-sm font-semibold text-brand-800 shadow-soft ring-1 ring-brand-100 backdrop-blur"
          >
            {/* "Live" dot: a soft ripple; stays still when the visitor prefers reduced motion. */}
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full rounded-full bg-aqua-500 opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-aqua-500" />
            </span>{' '}
            Free doorstep pickup · Verified NGOs only
          </p>
          <h1 data-hero-title className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Give your unused things a <span className="text-gradient">second home</span>.
          </h1>
          <p data-hero-lead className="mt-6 max-w-xl text-lg text-ink-700 sm:text-xl">
            Clothes your children outgrew, the extra pressure cooker, warm blankets. List them in minutes and a verified NGO,
            orphanage or family in need near you will collect them from your door.
          </p>
          {/* The entrance animates the wrappers; the magnetic pull moves the buttons inside them
              (one element must not be driven by both, or the hover tweens cut the entrance short). */}
          <div ref={magnetic} data-hero-cta className="mt-8 flex flex-col gap-3 sm:flex-row">
            <div className="flex">
              <ButtonLink data-magnetic to="/register?role=donor" size="lg" className="w-full shadow-glow sm:w-auto">
                Donate items
              </ButtonLink>
            </div>
            <div className="flex">
              <ButtonLink data-magnetic to="/register?role=ngo" size="lg" variant="secondary" className="w-full sm:w-auto">
                Register your NGO
              </ButtonLink>
            </div>
          </div>
          <ul data-hero-points className="mt-8 grid gap-2 text-base text-ink-700 sm:grid-cols-3">
            {['No payments, ever', 'Pickup from home', 'Every NGO checked'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded-full bg-brand-100 text-brand-700">
                  <CheckIcon size={16} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div data-hero-art className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div ref={scene} data-depth="25" className="relative">
            <div className="absolute inset-6 rounded-[2.5rem] bg-gradient-to-br from-brand-200/70 to-indigo-200/60 blur-2xl" aria-hidden />
            <HeroIllustration className="relative h-auto w-full drop-shadow-xl" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Counter({ value, label, loading, fallback }: { value: number | null; label: string; loading: boolean; fallback?: string }) {
  const { ref, value: shown } = useCountUp<HTMLParagraphElement>(value);
  return (
    <div data-reveal className="rounded-2xl bg-white/10 px-2 py-5 text-center ring-1 ring-white/15 backdrop-blur-sm">
      <p className="font-display text-4xl font-bold text-white tabular-nums sm:text-5xl" ref={ref}>
        {loading ? (
          <Skeleton className="mx-auto h-11 w-20 opacity-30" />
        ) : value === null || value === 0 ? (
          <span className="text-2xl sm:text-3xl">{fallback ?? '—'}</span>
        ) : (
          shown.toLocaleString('en-IN')
        )}
      </p>
      <p className="mt-1 text-base text-brand-100">{label}</p>
    </div>
  );
}

function ImpactStrip() {
  const { data, loading, error } = useFetch<PublicStats>('/stats/public');
  const ref = useReveal<HTMLElement>([], '[data-reveal]', { y: 40, scale: 0.8, rotationX: -40 });
  // Graceful fallback: if stats can't load, show a short message instead of zeros.
  if (error) {
    return (
      <section aria-label="Our impact" className="ocean">
        <p className="mx-auto max-w-page px-4 py-8 text-center text-lg text-brand-100 sm:px-6 lg:px-10">
          A growing community of donors and verified organizations across India.
        </p>
      </section>
    );
  }
  return (
    <section ref={ref} aria-label="Our impact" className="ocean relative overflow-hidden">
      <div className="absolute -left-20 -top-24 size-72 rounded-full bg-aqua-500/25 blur-3xl" aria-hidden />
      <div className="absolute -bottom-24 right-10 size-72 rounded-full bg-indigo-400/30 blur-3xl" aria-hidden />
      <div className="relative mx-auto grid max-w-page grid-cols-2 gap-4 px-4 py-10 [perspective:800px] sm:px-6 lg:grid-cols-4 lg:px-10">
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
  const ref = useRef<HTMLElement>(null);
  const tilt = useTilt<HTMLOListElement>();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from('[data-how-head] > *', {
          y: 40,
          autoAlpha: 0,
          stagger: 0.12,
          duration: 0.9,
          ease: 'expo.out',
          scrollTrigger: { trigger: '[data-how-head]', start: 'top 85%' },
        });
        // Cards flip up out of the page one after another; the step numbers spin in.
        gsap.from('[data-step]', {
          y: 120,
          rotationX: -35,
          transformPerspective: 900,
          transformOrigin: '50% 100%',
          autoAlpha: 0,
          duration: 1.1,
          stagger: 0.18,
          ease: 'expo.out',
          scrollTrigger: { trigger: '[data-steps]', start: 'top 80%' },
        });
        gsap.from('[data-step-number]', {
          scale: 0,
          rotation: -180,
          duration: 0.9,
          stagger: 0.18,
          delay: 0.4,
          ease: 'back.out(2)',
          scrollTrigger: { trigger: '[data-steps]', start: 'top 80%' },
        });
        // The line joining the steps draws itself as you scroll through the section.
        gsap.fromTo(
          '[data-steps-line]',
          { scaleX: 0 },
          { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '[data-steps]', start: 'top 75%', end: 'bottom 60%', scrub: 0.5 } },
        );
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <section ref={ref} id="how" aria-labelledby="how-title" className="mx-auto max-w-page scroll-mt-24 px-4 py-16 sm:px-6 lg:px-10 sm:py-24">
      <div data-how-head className="text-center">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-aqua-700">How it works</p>
        <h2 id="how-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Three simple steps
        </h2>
      </div>
      <div data-steps className="relative mt-12">
        <div
          data-steps-line
          aria-hidden
          className="absolute left-[16%] right-[16%] top-1/2 hidden h-1 origin-left rounded-full bg-gradient-to-r from-brand-400 via-indigo-400 to-aqua-500 md:block"
        />
        <ol ref={tilt} className="relative grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} data-step>
              <div data-tilt className="h-full rounded-3xl bg-mist-50 p-6 shadow-soft ring-1 ring-mist-300/70">
                <div className="rounded-2xl bg-gradient-to-br from-brand-50 to-aqua-50 p-2">{s.art}</div>
                <p className="mt-5 flex items-center gap-3">
                  <span
                    data-step-number
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-600 to-indigo-600 text-lg font-bold text-white shadow-glow"
                  >
                    {i + 1}
                  </span>
                  <span className="font-display text-xl font-semibold leading-snug">{s.title}</span>
                </p>
                <p className="mt-2 text-base text-ink-700">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Trust() {
  const points = [
    { title: 'Government ID check', text: 'NGOs and orphanages give their NGO Darpan ID (from NITI Aayog), which our team checks before approval.' },
    { title: 'A person reviews every profile', text: 'Our team reads the details and documents before an organization appears to donors.' },
    { title: 'Ongoing accountability', text: 'If something changes or doesn’t look right, verification is paused until it is fixed.' },
  ];
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const trigger = { trigger: ref.current, start: 'top 75%' };
        // Art swings in and then drifts with the scroll; points slide in from the left.
        gsap.from('[data-trust-art]', { x: 120, rotation: 8, autoAlpha: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: trigger });
        gsap.to('[data-trust-art]', { yPercent: -12, ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top bottom', end: 'bottom top', scrub: true } });
        gsap.from('[data-trust-head] > *', { y: 40, autoAlpha: 0, stagger: 0.12, duration: 0.9, ease: 'expo.out', scrollTrigger: trigger });
        gsap.from('[data-trust-point]', { x: -80, autoAlpha: 0, duration: 0.9, stagger: 0.15, ease: 'expo.out', scrollTrigger: { trigger: '[data-trust-points]', start: 'top 80%' } });
        gsap.from('[data-trust-icon]', { scale: 0, rotation: -90, duration: 0.8, stagger: 0.15, delay: 0.25, ease: 'back.out(2.5)', scrollTrigger: { trigger: '[data-trust-points]', start: 'top 80%' } });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <section ref={ref} id="trust" aria-labelledby="trust-title" className="relative scroll-mt-24 overflow-hidden bg-gradient-to-b from-mist-200/70 to-mist-100">
      <div className="mx-auto grid max-w-page items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-10 lg:py-24">
        <div data-trust-art className="mx-auto w-full max-w-md lg:order-2">
          <TrustArt />
        </div>
        <div>
          <div data-trust-head>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-aqua-700">Why you can trust it</p>
            <h2 id="trust-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Only verified organizations can receive donations
            </h2>
          </div>
          <ul data-trust-points className="mt-8 space-y-5">
            {points.map((p) => (
              <li key={p.title} data-trust-point className="flex gap-4 rounded-2xl bg-mist-50/70 p-3 ring-1 ring-mist-300/50">
                <span data-trust-icon className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-indigo-600 text-white shadow-glow">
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
  const reveal = useReveal<HTMLElement>([loading], '[data-reveal], [data-reveal-grid] > *', { y: 80, rotation: 4, scale: 0.9 });
  const tilt = useTilt<HTMLDivElement>([loading]);
  if (error || (!loading && !data?.items.length)) return null;
  return (
    <section ref={reveal} aria-labelledby="featured-title" className="mx-auto max-w-page px-4 py-16 sm:px-6 lg:px-10 sm:py-24">
      <div data-reveal className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-aqua-700">Near you</p>
          <h2 id="featured-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Organizations ready to receive
          </h2>
        </div>
        <ButtonLink to="/organizations" variant="ghost">
          See all →
        </ButtonLink>
      </div>
      <div ref={tilt} data-reveal-grid className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {loading
          ? [0, 1, 2].map((i) => <SkeletonCard key={i} lines={4} />)
          : data!.items.map((o) => (
              <div key={o.id} className="h-full">
                <div data-tilt className="h-full">
                  <OrgCard org={o} />
                </div>
              </div>
            ))}
      </div>
    </section>
  );
}

function FinalCta() {
  const ref = useRef<HTMLElement>(null);
  const magnetic = useMagnetic<HTMLDivElement>();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // The band grows from a small card to full size as it scrolls in, then its text rises.
        gsap.fromTo(
          '[data-cta-band]',
          { scale: 0.82, borderRadius: '4rem' },
          { scale: 1, borderRadius: '2rem', ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top 95%', end: 'top 45%', scrub: 0.6 } },
        );
        gsap.from('[data-cta-band] [data-cta-item]', {
          y: 50,
          autoAlpha: 0,
          stagger: 0.12,
          duration: 0.9,
          ease: 'expo.out',
          scrollTrigger: { trigger: ref.current, start: 'top 60%' },
        });
        // Decorative rings turn slowly forever.
        gsap.to('[data-cta-ring]', { rotation: 360, duration: 30, ease: 'none', repeat: -1 });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <section ref={ref} className="mx-auto max-w-page px-4 sm:px-6 lg:px-10">
      <div data-cta-band className="ocean relative overflow-hidden rounded-[2rem] px-6 py-14 text-center sm:px-12 sm:py-20">
        <div data-cta-ring aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full border-[28px] border-dashed border-white/10" />
        <div data-cta-ring aria-hidden className="absolute -bottom-28 -left-16 size-96 rounded-full border-[36px] border-dotted border-aqua-300/20" />
        <h2 data-cta-item className="relative text-3xl font-bold tracking-tight text-white sm:text-4xl">
          That cupboard full of “someday” could help someone today.
        </h2>
        <p data-cta-item className="relative mx-auto mt-4 max-w-xl text-lg text-brand-100">
          It takes about two minutes to sign up. Pickup is free.
        </p>
        <div ref={magnetic} data-cta-item className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <ButtonLink data-magnetic to="/register?role=donor" size="lg" className="!bg-mist-50 !text-brand-800 hover:!bg-white">
            Start donating
          </ButtonLink>
          <ButtonLink data-magnetic to="/register?role=ngo" size="lg" variant="ghost" className="!text-white ring-2 ring-inset ring-white/60 hover:bg-white/10">
            I run an NGO
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
