import { useEffect, type RefObject } from 'react';

interface UseLiquidGlassDynamicsOptions {
  /** Direct ref to the scroll container (preferred over scrollSelector to avoid DOM query timing races). */
  scrollRef?: RefObject<HTMLElement | null>;
  /** Optional selector for a scroll container that shifts the top specular glint during scrolling. */
  scrollSelector?: string;
  /** Disable dynamic listeners when the surface is not mounted or inactive (e.g. closed modal). */
  enabled?: boolean;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * Updates Liquid Glass specular highlight CSS variables directly on the DOM node
 * via requestAnimationFrame + passive listeners — zero React state, zero re-renders.
 */
export function useLiquidGlassDynamics(
  ref: RefObject<HTMLElement | null>,
  options: UseLiquidGlassDynamicsOptions = {},
): void {
  const { scrollRef, scrollSelector, enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const transparencyQuery = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
    if (motionQuery?.matches || transparencyQuery?.matches) {
      return;
    }

    let rafId: number | null = null;
    let pendingX: number | null = null;
    let pendingOpacity: number | null = null;

    const flush = () => {
      rafId = null;
      if (pendingX !== null) {
        el.style.setProperty('--glass-specular-x', `${pendingX.toFixed(1)}%`);
        pendingX = null;
      }
      if (pendingOpacity !== null) {
        el.style.setProperty('--glass-specular-opacity', pendingOpacity.toFixed(2));
        pendingOpacity = null;
      }
    };

    const scheduleUpdate = (xPercent: number, opacity?: number) => {
      pendingX = clamp(xPercent, 8, 92);
      if (typeof opacity === 'number') {
        pendingOpacity = clamp(opacity, 0.45, 1);
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const xPercent = ((event.clientX - rect.left) / rect.width) * 100;
      scheduleUpdate(xPercent, 1);
    };

    const handlePointerLeave = () => {
      scheduleUpdate(50, 0.78);
    };

    const handleTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const xPercent = ((touch.clientX - rect.left) / rect.width) * 100;
      scheduleUpdate(xPercent, 1);
    };

    const handleTouchEnd = () => {
      scheduleUpdate(50, 0.78);
    };

    const scrollTarget: HTMLElement | Window =
      scrollRef?.current ??
      (scrollSelector ? document.querySelector<HTMLElement>(scrollSelector) : null) ??
      window;

    const handleScroll = () => {
      const scrollTop =
        scrollTarget instanceof Window ? scrollTarget.scrollY : scrollTarget.scrollTop;
      // Smooth sine glide across the top hairline as the user scrolls
      const xPercent = 50 + Math.sin(scrollTop / 180) * 32;
      const opacity = scrollTop > 12 ? 0.96 : 0.78;
      scheduleUpdate(xPercent, opacity);
    };

    const hasScrollSource = Boolean(scrollRef || scrollSelector);
    el.addEventListener('pointermove', handlePointerMove, { passive: true });
    el.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    if (hasScrollSource) {
      scrollTarget.addEventListener('scroll', handleScroll, { passive: true });
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerleave', handlePointerLeave);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      if (hasScrollSource) {
        scrollTarget.removeEventListener('scroll', handleScroll);
      }
    };
  }, [ref, scrollRef, scrollSelector, enabled]);
}
