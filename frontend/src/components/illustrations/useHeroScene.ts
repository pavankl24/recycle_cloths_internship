import { useRef } from 'react';
import { gsap, HOVER_OK, MOTION_OK, useGSAP } from '../../lib/motion';

/**
 * Brings the HeroIllustration to life (GSAP), for any element that contains it:
 * - Entrance: the box drops in, the van drives in, hearts and sparkles pop.
 * - Idle: sun rays turn, hearts bob, sparkles twinkle, the van idles.
 * - Click / tap: hearts burst out of the door (house) or the box, the van
 *   drives off and comes back round, the sun spins up.
 * - Hover (mouse/trackpad): the door swings wide, the box wiggles, the van
 *   edges forward, the sun glows bigger.
 * Everything is off when the visitor prefers reduced motion. The parts are
 * found by their data-anim attributes in Hero.tsx.
 *
 * @param delay seconds before the entrance starts (to follow other animations).
 */
export function useHeroScene<E extends HTMLElement>(delay = 0) {
  const scope = useRef<E>(null);

  useGSAP(
    (_context, contextSafe) => {
      const mm = gsap.matchMedia();
      const q = (sel: string) => scope.current?.querySelector<SVGGElement>(sel) ?? null;

      mm.add(MOTION_OK, () => {
        gsap
          .timeline({ delay })
          .from('[data-anim="box"]', { y: -120, rotation: -8, svgOrigin: '480 380', duration: 1, ease: 'bounce.out' }, 0)
          .from('[data-anim="van"]', { x: 260, duration: 1.4, ease: 'power4.out' }, 0.2)
          .from('[data-anim="route"]', { opacity: 0, duration: 0.6 }, 1)
          .from('[data-anim="float"], [data-anim="twinkle"]', { scale: 0, transformOrigin: '50% 50%', duration: 0.6, stagger: 0.1, ease: 'back.out(3)' }, 0.6);

        gsap.to('[data-anim="rays"]', { rotation: 360, svgOrigin: '660 96', duration: 24, ease: 'none', repeat: -1 });
        gsap.to('[data-anim="float"]', { y: -14, duration: 2.2, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: 0.6, delay: delay + 1.2 });
        gsap.to('[data-anim="twinkle"]', { scale: 0.6, opacity: 0.5, transformOrigin: '50% 50%', duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: 0.4, delay: delay + 1.2 });
        gsap.to('[data-anim="van"]', { y: -3, duration: 0.35, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: delay + 1.6 });

        const house = q('[data-anim="house"]');
        const box = q('[data-anim="box"]');
        const van = q('[data-anim="van"]');
        const sun = q('[data-anim="sun"]');
        const rays = q('[data-anim="rays"]');
        const bursts = gsap.utils.toArray<SVGGElement>('[data-anim="burst"]', scope.current);
        const spin = rays ? gsap.getTweensOf(rays)[0] : undefined;

        const burst = contextSafe!((dx: number, dy: number) => {
          bursts.forEach((h) => {
            gsap.fromTo(
              h,
              { x: dx, y: dy, opacity: 1, scale: 0.5, rotation: 0, transformOrigin: '50% 50%' },
              {
                x: dx + gsap.utils.random(-140, 140),
                y: dy + gsap.utils.random(-230, -130),
                scale: gsap.utils.random(0.9, 1.6),
                rotation: gsap.utils.random(-40, 40),
                opacity: 0,
                duration: gsap.utils.random(1, 1.5),
                ease: 'power2.out',
                overwrite: true,
              },
            );
          });
        });
        const onHouse = contextSafe!(() => {
          gsap.fromTo(house, { y: 0 }, { y: -14, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out', overwrite: 'auto' });
          burst(-178, 20);
        });
        const onBox = contextSafe!(() => {
          gsap.fromTo(
            box,
            { y: 0, rotation: 0 },
            {
              keyframes: [
                { y: -30, rotation: -6, duration: 0.18 },
                { y: 0, rotation: 4, duration: 0.25, ease: 'bounce.out' },
                { rotation: 0, duration: 0.15 },
              ],
              svgOrigin: '480 386',
              overwrite: 'auto',
            },
          );
          burst(0, 0);
        });
        const onVan = contextSafe!(() => {
          // The van always bobs gently, so "is it driving?" is a flag, not gsap.isTweening().
          if (!van || van.dataset.driving) return;
          van.dataset.driving = '1';
          gsap
            .timeline({ onComplete: () => delete van.dataset.driving })
            .to(van, { x: 320, duration: 0.7, ease: 'power3.in' })
            .set(van, { x: -760 })
            .to(van, { x: 0, duration: 1.1, ease: 'power3.out' });
        });
        const onSun = contextSafe!(() => {
          if (spin) gsap.fromTo(spin, { timeScale: 30 }, { timeScale: 1, duration: 2.5, ease: 'power2.out' });
          gsap.fromTo(sun, { scale: 1 }, { scale: 1.25, svgOrigin: '660 96', duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.out' });
        });
        const clicks: [Element | null, () => void][] = [
          [house, onHouse],
          [box, onBox],
          [van, onVan],
          [sun, onSun],
        ];
        clicks.forEach(([el, fn]) => el?.addEventListener('click', fn));
        return () => clicks.forEach(([el, fn]) => el?.removeEventListener('click', fn));
      });

      mm.add(HOVER_OK, () => {
        const vanDriving = () => Boolean(q('[data-anim="van"]')?.dataset.driving);
        const pairs: [Element | null, () => void, () => void][] = [
          [
            q('[data-anim="house"]'),
            contextSafe!(() => gsap.to('[data-anim="door"]', { scaleX: 2.2, svgOrigin: '316 330', duration: 0.6, ease: 'back.out(2)' })),
            contextSafe!(() => gsap.to('[data-anim="door"]', { scaleX: 1, svgOrigin: '316 330', duration: 0.5, ease: 'power2.out' })),
          ],
          [
            q('[data-anim="box"]'),
            contextSafe!(() =>
              gsap.fromTo('[data-anim="box"]', { rotation: 0 }, { keyframes: { rotation: [0, -4, 4, -3, 2, 0] }, svgOrigin: '480 386', duration: 0.6, ease: 'none' }),
            ),
            () => undefined,
          ],
          [
            q('[data-anim="van"]'),
            contextSafe!(() => !vanDriving() && gsap.to('[data-anim="van"]', { x: 18, duration: 0.4, ease: 'power2.out' })),
            contextSafe!(() => !vanDriving() && gsap.to('[data-anim="van"]', { x: 0, duration: 0.6, ease: 'elastic.out(1, 0.5)' })),
          ],
          [
            q('[data-anim="sun"]'),
            contextSafe!(() => gsap.to('[data-anim="sun"]', { scale: 1.15, svgOrigin: '660 96', duration: 0.4, ease: 'back.out(2)' })),
            contextSafe!(() => gsap.to('[data-anim="sun"]', { scale: 1, svgOrigin: '660 96', duration: 0.5 })),
          ],
        ];
        pairs.forEach(([el, enter, leave]) => {
          el?.addEventListener('pointerenter', enter);
          el?.addEventListener('pointerleave', leave);
        });
        return () =>
          pairs.forEach(([el, enter, leave]) => {
            el?.removeEventListener('pointerenter', enter);
            el?.removeEventListener('pointerleave', leave);
          });
      });
      return () => mm.revert();
    },
    { scope },
  );

  return scope;
}
