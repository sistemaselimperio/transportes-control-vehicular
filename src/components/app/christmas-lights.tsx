"use client";

import { GARLAND_OVERHANG_PX } from "@/lib/season";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";

/** Classic string: red, green, plate yellow, blue. */
const BULB_COLORS = ["#e11d2e", "#16a34a", "#facc15", "#2563eb"] as const;
/** Baubles alternate red and gold. */
const BAUBLE_COLORS = ["#c8102e", "#e0a82e"] as const;

const FLASH_MS = 450;
const ALL_FLASH_MS = 800;

/**
 * State of one light string: which bulbs are flashing, and the "touched at least once" set of
 * bulbs. When every bulb has been touched the whole string flashes once and the set starts over.
 */
function useLightString(total: number) {
  const touched = useRef(new Set<number>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [flashing, setFlashing] = useState<ReadonlySet<number>>(new Set());
  const [allFlash, setAllFlash] = useState(false);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  // A different bulb count is a different string: start the tally over.
  useEffect(() => {
    touched.current.clear();
  }, [total]);

  function later(fn: () => void, ms: number) {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }

  /** Flashes one bulb. */
  function flash(id: number) {
    setFlashing((prev) => new Set(prev).add(id));
    later(
      () =>
        setFlashing((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        }),
      FLASH_MS,
    );
  }

  /** Flashes a bulb and counts it; the last one still untouched sets off the whole string. */
  function touch(index: number) {
    flash(index);
    touched.current.add(index);
    if (touched.current.size >= total) {
      touched.current.clear();
      setAllFlash(true);
      later(() => setAllFlash(false), ALL_FLASH_MS);
    }
  }

  return { flashing, allFlash, touch };
}

/** A touch fires click too; only a real mouse hover should count as a hover. */
function hoverProps(fire: () => void) {
  return {
    onClick: fire,
    onPointerEnter: (e: ReactPointerEvent) => {
      if (e.pointerType === "mouse") fire();
    },
  };
}

/**
 * Decorative string of light bulbs (hidden outside the season by the `.xmas` gate). The bulbs are
 * always lit with a staggered twinkle; touching or hovering one flashes it, and once every bulb has
 * been touched the whole string flashes once and starts over. Animation is CSS (opacity/transform),
 * and `prefers-reduced-motion` turns it all off. Purely decorative, so it stays out of the a11y tree.
 */
export function ChristmasLights({ count, className = "" }: { count: number; className?: string }) {
  const string = useLightString(count);
  return (
    <div aria-hidden className={`xmas-lights ${className}`} data-all={string.allFlash ? "" : undefined}>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          tabIndex={-1}
          aria-hidden
          className="xmas-bulb"
          data-flash={string.flashing.has(i) ? "" : undefined}
          style={{ "--bulb": BULB_COLORS[i % BULB_COLORS.length], "--i": i } as CSSProperties}
          {...hoverProps(() => string.touch(i))}
        >
          <span className="xmas-socket" />
          <span className="xmas-glass" />
        </button>
      ))}
    </div>
  );
}

/** Fixed tables so the layout is irregular but identical on every render (no hydration mismatch). */
const ALONG = [-3, 2, -1, 4, 0, -4, 1, 3];
const ACROSS = [-3, 3, -2, 4, -4, 1, 3, -3];
const SIZES = [9, 8, 10, 9];
/** Distance between baubles along a run. */
const SEG = 27;
/** Thickness of the pine band (the tile height in the pine tiles in `christmas.css`). */
const PINE = 30;

/*
 * Frame geometry. Every run is anchored with CSS to an edge of its parent (top, bottom, left, or the
 * right edge plus the overhang), never to a measured size, so nothing moves when the size is known.
 * Ornaments are laid out from the start of each run at a fixed spacing; a vertical run is laid out for
 * a very tall parent and clipped by its container, so a shorter parent just shows fewer of them.
 */
/** Width of the sidebar the frame rings: `w-60`. */
const FRAME_W = 240;
const TOP = 11;
const LEFT = 10;
const BOTTOM = 11;
/** Where the horizontal runs start and end along x. */
const H_FROM = 24;
const H_LENGTH = FRAME_W + GARLAND_OVERHANG_PX - PINE / 2 - 10 - H_FROM;
/** The vertical runs start below the top run and are clipped just above the bottom run's core. */
const V_FROM = TOP + 12;
const V_CLIP_BOTTOM = 14;
const MAX_H = 1200;
/** The phone strip is laid out for a wide screen and clipped by its box. */
const STRIP_FROM = 8;
const MAX_STRIP_W = 800;
/**
 * The content frame (`content` mode) is two fixed runs: the top one continues the sidebar's top run
 * from where it ends, and the right one runs down the viewport edge. Both sit left of the page
 * scrollbar (fixed elements live in the viewport, which excludes the scrollbar).
 */
const CONTENT_LEFT = FRAME_W + GARLAND_OVERHANG_PX;
/** The top run starts this far inside the sidebar frame's top run, over its end, so there is no seam at the join. */
const CONTENT_JOIN_OVERLAP = 24;
/** Where the top run's ornaments start, measured from the viewport's left edge, and the gap kept before the right run. */
const CONTENT_ORNAMENTS_FROM = CONTENT_LEFT - 12;
const CONTENT_RIGHT_CLEARANCE = 28;
const MAX_CONTENT_W = 2600;
const MAX_CONTENT_H = 1800;
/** Half the width of a bulb and half of the widest bauble: an ornament counts as visible only when fully inside its run. */
const BULB_HALF = 7;
const BAUBLE_HALF = 10;

type Spot = { along: number; across: number };

/** Baubles every SEG px along a run and a bulb in each gap. `center` splits the leftover evenly. */
function runSpots(length: number, center: boolean) {
  const n = Math.max(1, Math.floor(length / SEG));
  const pad = center ? (length - n * SEG) / 2 : 0;
  const baubles: Spot[] = [];
  const bulbs: Spot[] = [];
  for (let k = 0; k < n; k++) baubles.push({ along: pad + (k + 0.5) * SEG + ALONG[k % ALONG.length], across: ACROSS[k % ACROSS.length] });
  for (let k = 1; k < n; k++) bulbs.push({ along: pad + k * SEG, across: k % 2 ? 2 : -2 });
  return { baubles, bulbs };
}

const H_RUN = runSpots(H_LENGTH, true);
const V_RUN = runSpots(MAX_H - V_FROM - V_CLIP_BOTTOM, false);
const STRIP_RUN = runSpots(MAX_STRIP_W - 2 * STRIP_FROM, false);
const TOP_RUN = runSpots(MAX_CONTENT_W, false);
const RIGHT_RUN = runSpots(MAX_CONTENT_H, false);

/** Bulb ids per run, so each bulb keeps its colour and blink phase wherever the run is drawn. */
const BASE = { top: 0, bottom: 100, left: 200, right: 400, strip: 0, contentTop: 0, contentRight: 400 } as const;

/** Three baubles clustered where two runs meet; `x` and `y` are CSS lengths of the cluster centre. */
const CORNER_CLUSTER = [
  [-4, -3, 10],
  [5, -1, 8],
  [-1, 5, 9],
] as const;

function Bauble({ i, style }: { i: number; style: CSSProperties }) {
  return (
    <span className="xmas-bauble" style={{ ...style, "--ball": BAUBLE_COLORS[i % 2], "--d": `${SIZES[i % SIZES.length]}px` } as CSSProperties}>
      <span className="xmas-ball" />
    </span>
  );
}

/**
 * Pine garland with baubles and twinkling bulbs. `frame` rings the whole parent (top, right, bottom
 * and left runs meeting at the corners); `strip` is one straight run along the top of its own box.
 * Every run is a straight band of the same thickness. All runs share one light string, so "touch every
 * bulb" means every visible bulb of the garland. Only that count uses the measured size: nothing is
 * positioned from it, so the garland is final from the first paint.
 */
export function PineGarland({ mode, className = "" }: { mode: "frame" | "strip" | "content"; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // `content` starts unmeasured (0): every ornament renders and the run's own box clips them, so the garland is complete from the first paint; the measure then drops the ones the box would slice.
  const [size, setSize] = useState({ w: mode === "frame" ? FRAME_W : mode === "content" ? 0 : 390, h: mode === "content" ? 0 : 800 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize((prev) => (prev.w === el.clientWidth && prev.h === el.clientHeight ? prev : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Room for the ornaments of each content run (0 until measured).
  const topRoom = size.w ? size.w - CONTENT_ORNAMENTS_FROM - CONTENT_RIGHT_CLEARANCE : Infinity;
  const rightRoom = size.h ? size.h - V_FROM : Infinity;

  const total = useMemo(() => {
    if (mode === "content") {
      const room = (w: number, spots: typeof TOP_RUN) => spots.bulbs.filter((b) => b.along + BULB_HALF <= w).length;
      return room(topRoom === Infinity ? 1440 - CONTENT_ORNAMENTS_FROM - CONTENT_RIGHT_CLEARANCE : topRoom, TOP_RUN) + room(rightRoom === Infinity ? 900 - V_FROM : rightRoom, RIGHT_RUN);
    }
    if (mode === "strip") return STRIP_RUN.bulbs.filter((b) => STRIP_FROM + b.along < size.w - 2).length;
    const visibleHeight = size.h - V_CLIP_BOTTOM - V_FROM;
    const vertical = V_RUN.bulbs.filter((b) => b.along < visibleHeight - 2).length;
    return 2 * H_RUN.bulbs.length + 2 * vertical;
  }, [mode, size, topRoom, rightRoom]);
  const string = useLightString(total);

  const bulb = (base: number, k: number, style: CSSProperties) => {
    const id = base + k;
    return (
      <button
        key={id}
        type="button"
        tabIndex={-1}
        aria-hidden
        className="xmas-bulb xmas-fb"
        data-flash={string.flashing.has(id) ? "" : undefined}
        style={{ ...style, "--bulb": BULB_COLORS[id % BULB_COLORS.length], "--i": id } as CSSProperties}
        {...hoverProps(() => string.touch(id))}
      >
        <span className="xmas-socket" />
        <span className="xmas-glass" />
      </button>
    );
  };

  /** Ornaments of one run, positioned inside the run's own container. */
  const run = (axis: "h" | "v", base: number, spots: typeof H_RUN, room = Infinity) => (
    <>
      {spots.baubles.filter((s) => s.along + BAUBLE_HALF <= room).map((s, k) => (
        <Bauble key={`b${k}`} i={base + k} style={axis === "h" ? { left: s.along, top: `calc(50% + ${s.across}px)` } : { top: s.along, left: `calc(50% + ${s.across}px)` }} />
      ))}
      {spots.bulbs.filter((s) => s.along + BULB_HALF <= room).map((s, j) =>
        bulb(base, j + 1, axis === "h" ? { left: s.along, top: `calc(50% + ${s.across}px)` } : { top: s.along, left: `calc(50% + ${s.across}px)` }),
      )}
    </>
  );

  const rootClass = `xmas pointer-events-none print:hidden ${mode === "frame" ? "absolute inset-0 z-30" : mode === "content" ? "fixed inset-0 z-30 hidden md:block" : "relative overflow-hidden"} ${className}`;

  if (mode === "strip") {
    return (
      <div ref={ref} aria-hidden className={rootClass} data-all={string.allFlash ? "" : undefined}>
        <div className="xmas-pine-h absolute inset-x-0" style={{ top: 13 - PINE / 2, height: PINE }} />
        <div className="absolute" style={{ top: 13 - PINE / 2, height: PINE, left: STRIP_FROM, width: MAX_STRIP_W - 2 * STRIP_FROM }}>
          {run("h", BASE.strip, STRIP_RUN)}
        </div>
      </div>
    );
  }

  const overhang = GARLAND_OVERHANG_PX;
  const corner = (left: string, top: string, base: number) =>
    CORNER_CLUSTER.map(([dx, dy, d], k) => (
      <span
        key={`${base}-${k}`}
        className="xmas-bauble"
        style={{ left: `calc(${left} + ${dx}px)`, top: `calc(${top} + ${dy}px)`, "--ball": BAUBLE_COLORS[(base + k) % 2], "--d": `${d}px` } as CSSProperties}
      >
        <span className="xmas-ball" />
      </span>
    ));

  if (mode === "content") {
    const edge = LEFT - PINE / 2;
    return (
      <div ref={ref} aria-hidden className={rootClass} data-all={string.allFlash ? "" : undefined}>
        {/* Right band, then the top band over its upper end, then each run's ornaments. */}
        <div className="xmas-pine-v absolute inset-y-0" style={{ right: -edge, width: PINE }} />
        <div className="xmas-pine-h absolute" style={{ left: CONTENT_LEFT - CONTENT_JOIN_OVERLAP, right: 0, top: TOP - PINE / 2, height: PINE, backgroundPositionX: -(CONTENT_LEFT - CONTENT_JOIN_OVERLAP) }} />
        <div className="absolute overflow-x-clip" style={{ left: CONTENT_ORNAMENTS_FROM, right: CONTENT_RIGHT_CLEARANCE, top: TOP - PINE / 2, height: PINE }}>
          {run("h", BASE.contentTop, TOP_RUN, topRoom)}
        </div>
        <div className="absolute overflow-y-clip" style={{ right: -edge, width: PINE, top: V_FROM, bottom: 0 }}>
          {run("v", BASE.contentRight, RIGHT_RUN, rightRoom)}
        </div>
        {corner(`100% - ${LEFT}px`, `${TOP}px`, 1)}
      </div>
    );
  }

  return (
    // The pine overshoots its box at the top and bottom (bushy tips): clip that vertically so it adds no page scroll; the right run hangs outside on purpose.
    <div ref={ref} aria-hidden className={rootClass} style={{ overflowY: "clip" }} data-all={string.allFlash ? "" : undefined}>
      {/* Vertical bands, then their ornaments (clipped above the bottom band). */}
      <div className="xmas-pine-v absolute inset-y-0" style={{ left: LEFT - PINE / 2, width: PINE }} />
      <div className="xmas-pine-v absolute inset-y-0" style={{ right: -overhang, width: PINE }} />
      <div className="absolute" style={{ left: LEFT - PINE / 2, width: PINE, top: V_FROM, bottom: V_CLIP_BOTTOM, overflowY: "clip" }}>
        {run("v", BASE.left, V_RUN)}
      </div>
      <div className="absolute" style={{ right: -overhang, width: PINE, top: V_FROM, bottom: V_CLIP_BOTTOM, overflowY: "clip" }}>
        {run("v", BASE.right, V_RUN)}
      </div>
      {/* Horizontal bands over the ends of the vertical ones, then their ornaments. */}
      <div className="xmas-pine-h absolute left-0" style={{ top: TOP - PINE / 2, height: PINE, right: -overhang }} />
      <div className="xmas-pine-h absolute left-0" style={{ bottom: -(PINE / 2 - BOTTOM), height: PINE, right: -overhang }} />
      <div className="absolute" style={{ top: TOP - PINE / 2, height: PINE, left: H_FROM, width: H_LENGTH }}>
        {run("h", BASE.top, H_RUN)}
      </div>
      <div className="absolute" style={{ bottom: -(PINE / 2 - BOTTOM), height: PINE, left: H_FROM, width: H_LENGTH }}>
        {run("h", BASE.bottom, H_RUN)}
      </div>
      {corner(`${LEFT}px`, `${TOP}px`, 0)}
      {corner(`100% + ${overhang - PINE / 2}px`, `${TOP}px`, 1)}
      {corner(`${LEFT}px`, `100% - ${BOTTOM}px`, 2)}
      {corner(`100% + ${overhang - PINE / 2}px`, `100% - ${BOTTOM}px`, 3)}
    </div>
  );
}
