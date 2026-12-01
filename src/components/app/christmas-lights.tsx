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

type Bulb = { id: number; x: number; y: number };
type Bauble = { id: string; x: number; y: number; color: string; d: number };

/** Fixed tables so the layout is irregular but identical on every render (no hydration mismatch). */
const ALONG = [-3, 2, -1, 4, 0, -4, 1, 3];
const ACROSS = [-3, 3, -2, 4, -4, 1, 3, -3];
const SIZES = [9, 8, 10, 9];
/** Distance between baubles along a run. */
const SEG = 27;
/** Thickness of the pine band (the tile height in `public/xmas`). */
const PINE = 30;

/**
 * Baubles and bulbs along one straight run: a bauble every ~34px, a bulb in each gap. `fixed` is the
 * run's centre line across, `from`/`to` its extent along. Counters continue across runs.
 */
function layoutRun(axis: "h" | "v", fixed: number, from: number, to: number, bulbs: Bulb[], baubles: Bauble[]) {
  const at = (along: number, across: number) => (axis === "h" ? { x: along, y: across } : { x: across, y: along });
  const n = Math.max(1, Math.floor((to - from) / SEG));
  const step = (to - from) / n;
  for (let k = 0; k < n; k++) {
    const id = baubles.length;
    baubles.push({
      id: `b${id}`,
      ...at(from + (k + 0.5) * step + ALONG[k % ALONG.length], fixed + ACROSS[id % ACROSS.length]),
      color: BAUBLE_COLORS[id % 2],
      d: SIZES[id % SIZES.length],
    });
  }
  for (let k = 1; k < n; k++) {
    bulbs.push({ id: bulbs.length, ...at(from + k * step, fixed + (k % 2 ? 2 : -2)) });
  }
}

/** Three baubles clustered where two runs meet. */
function layoutCorner(cx: number, cy: number, baubles: Bauble[]) {
  const offsets = [
    [-4, -3, 10],
    [5, -1, 8],
    [-1, 5, 9],
  ] as const;
  for (const [dx, dy, d] of offsets) {
    const id = baubles.length;
    baubles.push({ id: `b${id}`, x: cx + dx, y: cy + dy, color: BAUBLE_COLORS[id % 2], d });
  }
}

/**
 * Pine garland with baubles and twinkling bulbs. `frame` rings the whole parent (top, right, bottom
 * and left runs meeting at the corners, which fill their parent); `strip` is one straight run along
 * the top of its own box. Every run is a straight band of the same thickness. All runs share one light
 * string, so "touch every bulb" means every bulb of the garland. Counts come from the measured size.
 */
export function PineGarland({ mode, className = "" }: { mode: "frame" | "strip"; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 240, h: mode === "frame" ? 800 : 40 });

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

  const { w, h } = size;
  // Centre lines: the left run hugs the viewport edge, the right one straddles the border.
  const top = mode === "frame" ? 11 : 13;
  const left = 10;
  const right = w + GARLAND_OVERHANG_PX - PINE / 2;
  const bottom = h - 11;

  const { bulbs, baubles } = useMemo(() => {
    const bulbs: Bulb[] = [];
    const baubles: Bauble[] = [];
    if (mode === "strip") {
      layoutRun("h", top, 8, w - 8, bulbs, baubles);
    } else {
      layoutRun("h", top, 24, right - 10, bulbs, baubles);
      layoutRun("v", right, top + 12, bottom - 12, bulbs, baubles);
      layoutRun("h", bottom, 24, right - 10, bulbs, baubles);
      layoutRun("v", left, top + 12, bottom - 12, bulbs, baubles);
      for (const [cx, cy] of [
        [left, top],
        [right, top],
        [left, bottom],
        [right, bottom],
      ]) {
        layoutCorner(cx, cy, baubles);
      }
    }
    return { bulbs, baubles };
  }, [mode, top, right, bottom, w]);

  const string = useLightString(bulbs.length);

  const pine = (axis: "h" | "v", style: CSSProperties) => (
    <div className={`absolute ${axis === "h" ? "xmas-pine-h" : "xmas-pine-v"}`} style={style} />
  );

  return (
    <div
      ref={ref}
      aria-hidden
      className={`xmas pointer-events-none print:hidden ${mode === "frame" ? "absolute inset-0 z-30" : "relative overflow-hidden"} ${className}`}
      // The pine overshoots its box at the top and bottom (bushy tips): clip that vertically so it adds no page scroll; the right run hangs outside on purpose.
      style={mode === "frame" ? { overflowY: "clip" } : undefined}
      data-all={string.allFlash ? "" : undefined}
    >
      {mode === "strip" ? (
        pine("h", { left: 0, top: top - PINE / 2, width: w, height: PINE })
      ) : (
        <>
          {pine("v", { left: left - PINE / 2, top: 0, width: PINE, height: h })}
          {pine("v", { left: right - PINE / 2, top: 0, width: PINE, height: h })}
          {pine("h", { left: 0, top: top - PINE / 2, width: right + PINE / 2, height: PINE })}
          {pine("h", { left: 0, top: bottom - PINE / 2, width: right + PINE / 2, height: PINE })}
        </>
      )}
      {baubles.map((b) => (
        <span key={b.id} className="xmas-bauble" style={{ left: b.x, top: b.y, "--ball": b.color, "--d": `${b.d}px` } as CSSProperties}>
          <span className="xmas-ball" />
        </span>
      ))}
      {bulbs.map((b) => (
        <button
          key={b.id}
          type="button"
          tabIndex={-1}
          aria-hidden
          className="xmas-bulb xmas-fb"
          data-flash={string.flashing.has(b.id) ? "" : undefined}
          style={{ left: b.x, top: b.y, "--bulb": BULB_COLORS[b.id % BULB_COLORS.length], "--i": b.id } as CSSProperties}
          {...hoverProps(() => string.touch(b.id))}
        >
          <span className="xmas-socket" />
          <span className="xmas-glass" />
        </button>
      ))}
    </div>
  );
}
