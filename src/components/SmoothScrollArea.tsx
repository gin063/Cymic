import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

interface SmoothScrollAreaProps {
  /** Class applied to the inner scrollable content container (e.g. "queue-scroll", "lyrics-scroll ...") */
  className?: string;
  /** Optional external ref attached directly to the scrollable viewport element */
  scrollRef?: RefObject<HTMLDivElement | null>;
  /** Fires on mouse wheel scroll input */
  onWheel?: () => void;
  /** Fires when user starts dragging the custom overlay scrollbar thumb */
  onDragStart?: () => void;
  /** Fires when user finishes dragging the custom overlay scrollbar thumb */
  onDragEnd?: () => void;
  children: ReactNode;
}

/**
 * High-framerate custom overlay scroll area:
 * - Hides native Windows Chromium scrollbar (eliminates native drag flicker & stutter)
 * - Invisible at rest; fades in gently on wheel/scroll/hover, fades out slowly after idle
 * - Widens smoothly on hover/drag with a generous 14px invisible grab rail
 * - 120fps direct DOM pointer-captured dragging with zero React re-renders per frame
 */
export function SmoothScrollArea({
  className = "",
  scrollRef,
  onWheel,
  onDragStart,
  onDragEnd,
  children,
}: SmoothScrollAreaProps) {
  const internalRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  const [visible, setVisible] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [scrollable, setScrollable] = useState(false);

  const hoveringRailRef = useRef(false);
  const draggingRef = useRef(false);
  const visibleRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const metricsRef = useRef({
    maxScroll: 0,
    maxTravel: 1,
    thumbH: 32,
  });
  const dragStateRef = useRef<{
    startClientY: number;
    startScrollTop: number;
    maxScroll: number;
    maxTravel: number;
    zoomScale: number;
  }>({
    startClientY: 0,
    startScrollTop: 0,
    maxScroll: 0,
    maxTravel: 1,
    zoomScale: 1,
  });

  const setVisibleSafe = useCallback((next: boolean) => {
    if (visibleRef.current === next) return;
    visibleRef.current = next;
    setVisible(next);
  }, []);

  const setViewportNode = useCallback(
    (node: HTMLDivElement | null) => {
      internalRef.current = node;
      if (scrollRef) {
        (scrollRef as { current: HTMLDivElement | null }).current = node;
      }
    },
    [scrollRef]
  );

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      if (!hoveringRailRef.current && !draggingRef.current) {
        setVisibleSafe(false);
      }
      hideTimerRef.current = null;
    }, 1150);
  }, [clearHideTimer, setVisibleSafe]);

  // Fast transform-only thumb position update (ZERO layout reads!)
  const positionThumbFast = useCallback((scrollTop: number) => {
    const thumb = thumbRef.current;
    const { maxScroll, maxTravel } = metricsRef.current;
    if (!thumb || maxScroll <= 2) return;
    const ratio = Math.max(0, Math.min(1, scrollTop / maxScroll));
    thumb.style.transform = `translate3d(0, ${(ratio * maxTravel).toFixed(1)}px, 0)`;
  }, []);

  // Measure layout metrics ONLY when content/container size changes or when user wakes the scrollbar
  const measureMetrics = useCallback(() => {
    const vp = internalRef.current;
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!vp || !rail || !thumb) return;

    const clientH = vp.clientHeight;
    const scrollH = vp.scrollHeight;
    const maxScroll = scrollH - clientH;

    if (maxScroll <= 2 || clientH <= 0) {
      metricsRef.current = { maxScroll: 0, maxTravel: 1, thumbH: 0 };
      setScrollable((prev) => (prev ? false : prev));
      thumb.style.height = "0px";
      return;
    }

    setScrollable((prev) => (prev ? prev : true));

    const railH = rail.clientHeight || Math.max(20, clientH - 8);
    // True proportional thumb height down to 12px (10px on compact drawer) so 40 / 150 / 500+ track
    // playlists remain visibly distinct; invisible ::before hit pad keeps short thumbs effortless to grab.
    const minThumbH = railH > 260 ? 12 : 10;
    const thumbH = Math.max(minThumbH, Math.min(railH * 0.82, (clientH / scrollH) * railH));
    const maxTravel = Math.max(1, railH - thumbH);

    metricsRef.current = { maxScroll, maxTravel, thumbH };
    thumb.style.height = `${thumbH.toFixed(1)}px`;
    if (!draggingRef.current) {
      positionThumbFast(vp.scrollTop);
    }
  }, [positionThumbFast]);

  const wakeScrollbar = useCallback(() => {
    // Avoid forcing synchronous layout reflow on every wheel tick while scrollbar is already awake;
    // ResizeObserver keeps metrics up-to-date asynchronously whenever content/container changes.
    if (!visibleRef.current || metricsRef.current.maxScroll <= 2) {
      measureMetrics();
    }
    if (metricsRef.current.maxScroll <= 2) return;
    setVisibleSafe(true);
    scheduleHide();
  }, [measureMetrics, setVisibleSafe, scheduleHide]);

  useEffect(() => {
    const vp = internalRef.current;
    if (!vp) return;
    measureMetrics();

    let debounceTimer: number | null = null;
    let rafId = 0;

    // Coalesce resize/mutation measurements so animating a sibling (like search bar collapse)
    // NEVER forces synchronous layout thrashing on every frame while scrollbar is hidden!
    const scheduleMeasure = () => {
      // Never fight active pointer thumb dragging with asynchronous ResizeObserver re-measures
      if (draggingRef.current) return;
      if (visibleRef.current) {
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            if (!draggingRef.current) measureMetrics();
          });
        }
        return;
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!draggingRef.current) measureMetrics();
      }, 140);
    };

    const ro = new ResizeObserver(scheduleMeasure);
    const reobserveAll = () => {
      ro.disconnect();
      ro.observe(vp);
      for (const child of Array.from(vp.children)) {
        ro.observe(child);
      }
    };
    reobserveAll();
    const mo = new MutationObserver(() => {
      reobserveAll();
      scheduleMeasure();
    });
    mo.observe(vp, { childList: true, subtree: false });

    return () => {
      ro.disconnect();
      mo.disconnect();
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (rafId) cancelAnimationFrame(rafId);
      clearHideTimer();
    };
  }, [measureMetrics, clearHideTimer]);

  // Zero-layout-read scroll handler: skips DOM completely when scrollbar is hidden or under direct thumb drag!
  const handleViewportScroll = () => {
    if (!visibleRef.current || draggingRef.current) return;
    const vp = internalRef.current;
    if (vp) positionThumbFast(vp.scrollTop);
  };

  const handleViewportWheel = () => {
    wakeScrollbar();
    onWheel?.();
  };

  const handleRailPointerEnter = () => {
    hoveringRailRef.current = true;
    measureMetrics();
    if (metricsRef.current.maxScroll > 2) {
      clearHideTimer();
      setVisibleSafe(true);
    }
  };

  const handleRailPointerLeave = () => {
    hoveringRailRef.current = false;
    if (!draggingRef.current) {
      scheduleHide();
    }
  };

  const handleRailPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const vp = internalRef.current;
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!vp || !rail || !thumb) return;

    measureMetrics();
    const { maxScroll, maxTravel, thumbH } = metricsRef.current;
    if (maxScroll <= 2) return;

    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const railRect = rail.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    const railH = rail.clientHeight || Math.max(20, vp.clientHeight - 8);
    const zoomScale = railH > 0 && railRect.height > 0 ? railRect.height / railH : 1;

    // If clicked outside the thumb (+8px invisible cushion), jump directly so thumb centers on click point
    const clickedThumb = e.clientY >= thumbRect.top - 8 && e.clientY <= thumbRect.bottom + 8;
    if (!clickedThumb) {
      const clickOffset = (e.clientY - railRect.top) / zoomScale - thumbH / 2;
      const ratio = Math.max(0, Math.min(1, clickOffset / maxTravel));
      const jumped = Math.round(ratio * maxScroll);
      vp.scrollTop = jumped;
      positionThumbFast(jumped);
    }

    dragStateRef.current = {
      startClientY: e.clientY,
      startScrollTop: vp.scrollTop,
      maxScroll,
      maxTravel,
      zoomScale,
    };

    draggingRef.current = true;
    setDragging(true);
    clearHideTimer();
    setVisibleSafe(true);
    onDragStart?.();
  };

  const handleRailPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const vp = internalRef.current;
    if (!vp) return;
    const { startClientY, startScrollTop, maxScroll, maxTravel, zoomScale } = dragStateRef.current;
    const dy = (e.clientY - startClientY) / zoomScale;
    const nextScroll = Math.round(
      Math.max(0, Math.min(maxScroll, startScrollTop + (dy / maxTravel) * maxScroll))
    );
    vp.scrollTop = nextScroll;
    positionThumbFast(nextScroll);
  };

  const finishDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    measureMetrics();
    scheduleHide();
    onDragEnd?.();
  };

  return (
    <div className="smooth-scroll-shell">
      <div
        ref={setViewportNode}
        className={`smooth-scroll-viewport ${className}`}
        onScroll={handleViewportScroll}
        onWheel={handleViewportWheel}
      >
        {children}
      </div>

      <div
        ref={railRef}
        className={`smooth-scroll-rail ${scrollable ? "is-scrollable" : ""} ${
          visible ? "is-visible" : ""
        } ${dragging ? "is-dragging" : ""}`}
        onPointerEnter={handleRailPointerEnter}
        onPointerLeave={handleRailPointerLeave}
        onPointerDown={handleRailPointerDown}
        onPointerMove={handleRailPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        aria-hidden="true"
      >
        <div ref={thumbRef} className="smooth-scroll-thumb" />
      </div>
    </div>
  );
}
