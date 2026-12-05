/**
 * All UI motion goes through GSAP (gsap core + the useGSAP hook).
 *
 * Rules (docs/DESIGN.md "Motion"):
 * - Every animation runs inside gsap.matchMedia(MOTION_OK), so visitors who
 *   ask for reduced motion get the final state at once, with nothing hidden.
 * - Animations only move and fade (transform/opacity); content is never
 *   unreachable if a tween does not run.
 * - useGSAP reverts everything on unmount, so no tween outlives its component.
 * - "Play when scrolled into view" uses a small scroll check (onFirstView)
 *   instead of GSAP's ScrollTrigger plugin: the animations are still GSAP
 *   tweens, and the first page stays about 18 KB (gzip) lighter.
 * Spinners and the skeleton shimmer stay as tiny CSS loops.
 */
import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { useRef, useState, type ComponentPropsWithoutRef } from 'react';

gsap.registerPlugin(useGSAP);
gsap.defaults({ ease: 'power3.out', duration: 0.45 });

export { gsap, useGSAP };

/** Media query under which animations run. */
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';

export const motionAllowed = () => typeof window !== 'undefined' && window.matchMedia(MOTION_OK).matches;

/** Properties cleared after an entrance, so later CSS (hover, focus) is untouched. */
const CLEAR = 'transform,opacity,visibility';

/**
 * Calls `onEnter` once per element, as soon as its top edge rises above
 * `line` (a fraction of the viewport height), checked now and on every
 * scroll/resize frame. Elements already scrolled past (a fast jump, an anchor
 * link, a restored scroll position) count too, so nothing stays hidden.
 * Elements reaching the line in the same frame arrive together as one batch.
 * Returns a function that stops watching.
 */
function onFirstView(elements: Element[], onEnter: (batch: Element[]) => void, line = 0.9) {
  let pending = [...elements];
  let frame = 0;
  const check = () => {
    frame = 0;
    const limit = window.innerHeight * line;
    const batch = pending.filter((el) => el.getBoundingClientRect().top < limit);
    if (!batch.length) return;
    pending = pending.filter((el) => !batch.includes(el));
    onEnter(batch);
    if (!pending.length) stop();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  check();
  return stop;
}

/**
 * Plays a short entrance animation on an element when it mounts (and again
 * when any dependency changes).
 */
export function useEnter<E extends HTMLElement>(from: gsap.TweenVars = {}, dependencies: unknown[] = []) {
  const ref = useRef<E>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        if (ref.current) gsap.from(ref.current, { autoAlpha: 0, y: 14, duration: 0.35, clearProps: CLEAR, ...from });
      });
      return () => mm.revert();
    },
    { dependencies, revertOnUpdate: true },
  );
  return ref;
}

/** A <div> that animates in when it mounts (all other props pass through). */
export function Enter({ from, ...props }: ComponentPropsWithoutRef<'div'> & { from?: gsap.TweenVars }) {
  const ref = useEnter<HTMLDivElement>(from);
  return <div ref={ref} {...props} />;
}

/**
 * Scroll reveal: every element marked `data-reveal` inside the returned ref
 * fades and rises into place the first time it scrolls into view, in small
 * staggered batches. Pass dependencies when the content loads later, and a
 * selector to reveal other elements (e.g. the cards of a grid).
 */
export function useReveal<E extends HTMLElement>(dependencies: unknown[] = [], selector = '[data-reveal]') {
  const ref = useRef<E>(null);
  useGSAP(
    (_context, contextSafe) => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const items = gsap.utils.toArray<HTMLElement>(selector, ref.current);
        if (!items.length) return;
        gsap.set(items, { autoAlpha: 0, y: 28 });
        // Elements entering together are animated as one staggered batch.
        const reveal = contextSafe!((batch: Element[]) => {
          gsap.to(batch, { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.1, clearProps: CLEAR });
        });
        return onFirstView(items, reveal);
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies, revertOnUpdate: true },
  );
  return ref;
}

/** Opens a <dialog> with a slide: from below on phones, or as given. */
export function animateDialogOpen(el: HTMLElement, from: gsap.TweenVars) {
  if (!motionAllowed()) return;
  gsap.fromTo(el, { autoAlpha: 0, ...from }, { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: 0.32, clearProps: CLEAR });
}

/**
 * Counts from 0 to `target` once the element scrolls into view.
 * Shows the number straight away when the visitor prefers reduced motion.
 */
export function useCountUp<E extends HTMLElement = HTMLElement>(target: number | null, durationMs = 1400) {
  const ref = useRef<E>(null);
  const [value, setValue] = useState(0);
  useGSAP(
    (_context, contextSafe) => {
      if (target === null) return;
      if (!motionAllowed() || !ref.current) {
        setValue(target);
        return;
      }
      const counter = { n: 0 };
      const count = contextSafe!(() => {
        gsap.to(counter, { n: target, duration: durationMs / 1000, ease: 'power2.out', onUpdate: () => setValue(Math.round(counter.n)) });
      });
      return onFirstView([ref.current], count);
    },
    { dependencies: [target, durationMs], revertOnUpdate: true },
  );
  return { ref, value };
}
