import { useRef, type ReactNode } from 'react';
import { gsap, HOVER_OK, MOTION_OK, SplitText, useGSAP } from '../lib/motion';
import { HeroIllustration, useHeroScene } from './illustrations';

/**
 * Greeting banner for the signed-in home pages: the same living scene as the
 * landing page (drifting orbs, the interactive house / box / van / sun) next
 * to the greeting. Used in place of PageHeader on the donor and NGO homes.
 */
export function WelcomeBanner({ eyebrow, title, description, actions }: { eyebrow: ReactNode; title: string; description: ReactNode; actions?: ReactNode }) {
  const scope = useRef<HTMLElement>(null);
  const scene = useHeroScene<HTMLDivElement>(0.3);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // aria: 'none': the split copy is aria-hidden and a plain copy is read instead.
        const split = SplitText.create('[data-banner-title]', { type: 'words,chars', mask: 'chars', aria: 'none' });
        gsap
          .timeline({ defaults: { ease: 'expo.out' } })
          .from(scope.current, { scale: 0.97, opacity: 0.01, duration: 0.8 })
          .from('[data-banner-eyebrow]', { x: -24, autoAlpha: 0, duration: 0.6 }, 0.1)
          .from(split.chars, { yPercent: 120, duration: 0.8, stagger: 0.035 }, 0.15)
          .from('[data-banner-text] > :not([data-banner-title]):not([data-banner-eyebrow])', { y: 20, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, 0.35)
          .from('[data-banner-art]', { scale: 0.8, rotation: -4, autoAlpha: 0, duration: 1.1, ease: 'elastic.out(1, 0.7)' }, 0.15);
        // The waving hand waves.
        gsap.to('[data-wave]', { rotation: 18, transformOrigin: '70% 80%', duration: 0.25, yoyo: true, repeat: 5, delay: 0.9, ease: 'sine.inOut' });
        gsap.utils.toArray<HTMLElement>('[data-orb]', scope.current).forEach((orb, i) => {
          gsap.to(orb, { x: gsap.utils.random(-50, 50), y: gsap.utils.random(-30, 30), scale: gsap.utils.random(0.9, 1.2), duration: gsap.utils.random(6, 9), ease: 'sine.inOut', yoyo: true, repeat: -1, delay: i * 0.4 });
        });
        return () => split.revert();
      });
      // Orbs and art follow the pointer a little while it is over the banner.
      mm.add(HOVER_OK, () => {
        const el = scope.current;
        if (!el) return;
        const layers = gsap.utils.toArray<HTMLElement>('[data-depth]', el).map((l) => ({
          depth: Number(l.dataset.depth),
          x: gsap.quickTo(l, 'x', { duration: 1, ease: 'power3.out' }),
          y: gsap.quickTo(l, 'y', { duration: 1, ease: 'power3.out' }),
        }));
        const move = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          const nx = (e.clientX - r.left) / r.width - 0.5;
          const ny = (e.clientY - r.top) / r.height - 0.5;
          layers.forEach((l) => {
            l.x(nx * l.depth);
            l.y(ny * l.depth);
          });
        };
        const leave = () => layers.forEach((l) => (l.x(0), l.y(0)));
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerleave', leave);
        return () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerleave', leave);
        };
      });
      return () => mm.revert();
    },
    { scope },
  );

  return (
    <header ref={scope} className="relative mb-6 sm:mb-8">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div data-depth="-30" className="absolute left-0 top-0">
          <div data-orb className="size-72 rounded-full bg-brand-400/25 blur-3xl" />
        </div>
        <div data-depth="40" className="absolute right-0 top-0">
          <div data-orb className="size-80 rounded-full bg-indigo-400/20 blur-3xl" />
        </div>
        <div data-depth="-20" className="absolute bottom-0 left-1/2">
          <div data-orb className="size-64 rounded-full bg-aqua-300/25 blur-3xl" />
        </div>
      </div>
      <div className="relative grid items-center gap-4 py-2 sm:py-4 md:grid-cols-[1fr_minmax(0,22rem)] lg:grid-cols-[1fr_minmax(0,26rem)]">
        <div data-banner-text className="min-w-0">
          <p data-banner-eyebrow className="mb-1 text-base font-semibold text-aqua-700">
            {eyebrow}
          </p>
          <h1 className="page-title flex flex-wrap items-baseline gap-x-2">
            <span className="sr-only">{title}</span>
            <span data-banner-title aria-hidden>
              {title}
            </span>
            <span data-wave aria-hidden className="inline-block">
              👋
            </span>
          </h1>
          <p className="mt-2 max-w-xl text-lg text-ink-700">{description}</p>
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
          <p className="mt-3 hidden text-sm text-ink-500 md:block">Tip: tap the house, the box, the van or the sun.</p>
        </div>
        <div data-banner-art className="mx-auto w-full max-w-sm md:max-w-none">
          <div ref={scene} data-depth="18">
            <HeroIllustration className="h-auto w-full drop-shadow-lg" />
          </div>
        </div>
      </div>
    </header>
  );
}
