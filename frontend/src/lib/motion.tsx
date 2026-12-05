/**
 * All UI motion goes through GSAP: the core, the ScrollTrigger and SplitText
 * plugins (both ship in the public `gsap` package under GSAP's no-charge
 * Standard License) and the useGSAP hook from @gsap/react.
 *
 * Rules (docs/DESIGN.md "Motion"):
 * - Every animation runs inside gsap.matchMedia(MOTION_OK), so visitors who
 *   ask for reduced motion get the final state at once, with nothing hidden.
 * - Animations move, scale, rotate and fade (transform/opacity only); content
 *   is never unreachable if a tween does not run.
 * - useGSAP reverts every tween, ScrollTrigger and split when a component
 *   unmounts, so nothing outlives its component.
 * Spinners and the skeleton shimmer stay as tiny CSS loops.
 */
import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useRef, useState, type ComponentPropsWithoutRef } from 'react';

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);
gsap.defaults({ ease: 'power3.out', duration: 0.6 });

export { gsap, ScrollTrigger, SplitText, useGSAP };

/** Media query under which animations run. */
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';
/** Fine pointer (mouse/trackpad): hover effects such as tilt and magnetic pull. */
export const HOVER_OK = '(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)';

export const motionAllowed = () => typeof window !== 'undefined' && window.matchMedia(MOTION_OK).matches;

/** Properties cleared after an entrance, so later CSS (hover, focus) is untouched. */
export const CLEAR = 'transform,opacity,visibility';

/**
 * Plays an entrance animation on an element when it mounts (and again when
 * any dependency changes). With `stagger`, the element's children animate one
 * after another instead of the element itself.
 */
export function useEnter<E extends HTMLElement>(from: gsap.TweenVars & { children?: boolean } = {}, dependencies: unknown[] = []) {
  const ref = useRef<E>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const el = ref.current;
        if (!el) return;
        const { children, ...vars } = from;
        const targets = children && el.children.length ? Array.from(el.children) : el;
        gsap.from(targets, { autoAlpha: 0, y: 18, duration: 0.45, clearProps: CLEAR, ...vars });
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
 * Scroll reveal: every element matching `selector` inside the returned ref
 * animates into place the first time it scrolls into view, in staggered
 * batches (ScrollTrigger.batch also fires for elements jumped past). `from`
 * sets where they come from; pass dependencies when content loads later.
 */
export function useReveal<E extends HTMLElement>(
  dependencies: unknown[] = [],
  selector = '[data-reveal]',
  from: gsap.TweenVars = { y: 48, scale: 0.96 },
) {
  const ref = useRef<E>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const items = gsap.utils.toArray<HTMLElement>(selector, ref.current);
        if (!items.length) return;
        gsap.set(items, { autoAlpha: 0, ...from });
        ScrollTrigger.batch(items, {
          start: 'top 88%',
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, { autoAlpha: 1, x: 0, y: 0, scale: 1, rotation: 0, rotationX: 0, duration: 0.9, ease: 'expo.out', stagger: 0.12, clearProps: CLEAR }),
        });
        // Content that arrives later (fetched cards) changes the page height: re-measure every
        // ScrollTrigger on the page so sections further down still start at the right place.
        if (dependencies.length) ScrollTrigger.refresh();
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies, revertOnUpdate: true },
  );
  return ref;
}

/** Opens a <dialog> with an animation from the given starting point. */
export function animateDialogOpen(el: HTMLElement, from: gsap.TweenVars) {
  if (!motionAllowed()) return;
  gsap.fromTo(el, { autoAlpha: 0, ...from }, { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: 0.45, ease: 'expo.out', clearProps: CLEAR });
}

/**
 * Counts from 0 to `target` once the element scrolls into view.
 * Shows the number straight away when the visitor prefers reduced motion.
 */
export function useCountUp<E extends HTMLElement = HTMLElement>(target: number | null, durationMs = 1800) {
  const ref = useRef<E>(null);
  const [value, setValue] = useState(0);
  useGSAP(
    () => {
      if (target === null) return;
      if (!motionAllowed() || !ref.current) {
        setValue(target);
        return;
      }
      const counter = { n: 0 };
      gsap.to(counter, {
        n: target,
        duration: durationMs / 1000,
        ease: 'power2.out',
        onUpdate: () => setValue(Math.round(counter.n)),
        scrollTrigger: { trigger: ref.current, start: 'top 92%', once: true },
      });
    },
    { dependencies: [target, durationMs], revertOnUpdate: true },
  );
  return { ref, value };
}

/**
 * Magnetic hover: elements marked `data-magnetic` inside the returned ref lean
 * towards the mouse pointer and spring back when it leaves. Mouse/trackpad
 * only, and off with reduced motion.
 */
export function useMagnetic<E extends HTMLElement>(strength = 0.35) {
  const ref = useRef<E>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(HOVER_OK, () => {
        const cleanups = gsap.utils.toArray<HTMLElement>('[data-magnetic]', ref.current).map((el) => {
          const x = gsap.quickTo(el, 'x', { duration: 0.4, ease: 'power3.out' });
          const y = gsap.quickTo(el, 'y', { duration: 0.4, ease: 'power3.out' });
          const move = (e: PointerEvent) => {
            const r = el.getBoundingClientRect();
            x((e.clientX - (r.left + r.width / 2)) * strength);
            y((e.clientY - (r.top + r.height / 2)) * strength);
          };
          const leave = () => gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.4)' });
          el.addEventListener('pointermove', move);
          el.addEventListener('pointerleave', leave);
          return () => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerleave', leave);
          };
        });
        return () => cleanups.forEach((c) => c());
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return ref;
}

/**
 * 3D tilt: elements marked `data-tilt` inside the returned ref rotate slightly
 * towards the pointer, with a soft lift, and settle back when it leaves.
 * Mouse/trackpad only, and off with reduced motion. Pass dependencies when the
 * cards load later.
 */
export function useTilt<E extends HTMLElement>(dependencies: unknown[] = [], maxDeg = 8) {
  const ref = useRef<E>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(HOVER_OK, () => {
        const cleanups = gsap.utils.toArray<HTMLElement>('[data-tilt]', ref.current).map((el) => {
          gsap.set(el, { transformPerspective: 800 });
          const rx = gsap.quickTo(el, 'rotationX', { duration: 0.5, ease: 'power3.out' });
          const ry = gsap.quickTo(el, 'rotationY', { duration: 0.5, ease: 'power3.out' });
          const move = (e: PointerEvent) => {
            const r = el.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width - 0.5;
            const py = (e.clientY - r.top) / r.height - 0.5;
            ry(px * maxDeg * 2);
            rx(-py * maxDeg * 2);
          };
          const enter = () => gsap.to(el, { y: -6, scale: 1.02, duration: 0.4 });
          const leave = () => gsap.to(el, { rotationX: 0, rotationY: 0, y: 0, scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.5)' });
          el.addEventListener('pointerenter', enter);
          el.addEventListener('pointermove', move);
          el.addEventListener('pointerleave', leave);
          return () => {
            el.removeEventListener('pointerenter', enter);
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerleave', leave);
          };
        });
        return () => cleanups.forEach((c) => c());
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies, revertOnUpdate: true },
  );
  return ref;
}
