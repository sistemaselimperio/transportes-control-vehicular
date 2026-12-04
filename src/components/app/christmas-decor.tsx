import type { CSSProperties } from "react";
import { PineGarland } from "@/components/app/christmas-lights";
import { GARLAND_OVERHANG_PX } from "@/lib/season";

/*
 * Seasonal decorations. They are always in the markup (pages prerender, so the date cannot be known
 * at render time) and the `.xmas` class hides them unless <html data-season="christmas"> is set by
 * the head script in `lib/season.ts`. All of them are aria-hidden and hidden when printing.
 */

const OUTLINE = "rgb(0 0 0 / 0.35)";

/** Flat red Santa hat with a white trim and pom-pom; the tip bends to the right. */
export function SantaHat({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 64 56" className={`xmas pointer-events-none print:hidden ${className}`}>
      <path d="M8 42 Q12 14 40 10 Q50 9 56 20 Q50 18 46 24 Q50 34 56 42 Z" fill="#d62828" stroke={OUTLINE} strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="4" y="40" width="56" height="12" rx="6" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.5" />
      <circle cx="56" cy="19" r="6" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.5" />
    </svg>
  );
}

/** Flat snowman with a red scarf. */
export function Snowman({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 64 96" className={`xmas pointer-events-none print:hidden ${className}`}>
      <g stroke="#6b7280" strokeWidth="2" strokeLinecap="round">
        <line x1="17" y1="42" x2="4" y2="34" />
        <line x1="47" y1="42" x2="60" y2="34" />
      </g>
      <g fill="#f8fafc" stroke="#94a3b8" strokeWidth="2">
        <circle cx="32" cy="70" r="24" />
        <circle cx="32" cy="40" r="17" />
        <circle cx="32" cy="18" r="13" />
      </g>
      <path d="M32 18 L44 21 L32 24 Z" fill="#ea580c" />
      <circle cx="27" cy="14" r="1.8" fill="#1b1d10" />
      <circle cx="37" cy="14" r="1.8" fill="#1b1d10" />
      <rect x="18" y="28" width="28" height="6" rx="3" fill="#d62828" />
      <rect x="36" y="31" width="7" height="14" rx="3" fill="#d62828" />
      <g fill="#1b1d10">
        <circle cx="32" cy="42" r="2" />
        <circle cx="32" cy="52" r="2" />
        <circle cx="32" cy="68" r="2.4" />
        <circle cx="32" cy="80" r="2.4" />
      </g>
    </svg>
  );
}

/** Straight pine strip with baubles and lights along the top of its own box (the phone top bar). */
export function Garland({ className = "" }: { className?: string }) {
  return <PineGarland mode="strip" className={className} />;
}

/** Lit garland frame around the whole desktop sidebar; place it in a positioned, non-scrolling wrapper. */
export function SidebarGarlandFrame() {
  return <PineGarland mode="frame" />;
}

/**
 * Fixed garland along the top of the content area (from where the sidebar's top run ends) and down the
 * right edge of the viewport, from `md`. Below `md` the phone top bar's strip is the top run. It has its
 * own light string, separate from the sidebar frame's. Season CSS pads <main> to keep content clear of it.
 */
export function ContentGarland() {
  return <PineGarland mode="content" />;
}

const RED = "#c8102e";
const GOLD = "#e0a82e";
const PINE_DARK = "#1f5a2e";
const PINE_MID = "#276a35";
const PINE_LIGHT = "#2f7a3e";

/** Little pine tree: three tiers, red and gold baubles, a gold star on top. */
function MiniTree({ className = "", swap = false }: { className?: string; swap?: boolean }) {
  const [a, b] = swap ? [GOLD, RED] : [RED, GOLD];
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 40 60" className={className}>
      <rect x="17" y="51" width="6" height="9" fill="#6b4423" />
      <g stroke={OUTLINE} strokeWidth="1" strokeLinejoin="round">
        <polygon points="20,26 38,52 2,52" fill={PINE_DARK} />
        <polygon points="20,15 34,38 6,38" fill={PINE_MID} />
        <polygon points="20,6 30,24 10,24" fill={PINE_LIGHT} />
      </g>
      <polygon points="20,0 22,4.5 27,4.8 23.2,8 24.4,12.8 20,10.2 15.6,12.8 16.8,8 13,4.8 18,4.5" fill={GOLD} stroke={OUTLINE} strokeWidth="0.8" strokeLinejoin="round" />
      <g stroke={OUTLINE} strokeWidth="0.8">
        <circle cx="19" cy="20" r="2.2" fill={a} />
        <circle cx="26" cy="33" r="2.4" fill={b} />
        <circle cx="13" cy="34" r="2.4" fill={a} />
        <circle cx="20" cy="43" r="2.6" fill={b} />
        <circle cx="10" cy="48" r="2.4" fill={b} />
        <circle cx="30" cy="47" r="2.4" fill={a} />
      </g>
    </svg>
  );
}

/** Scandinavian gnome: tall cone hat over the eyes, big white beard, round nose, small coat and boots. */
function Gnome({ className = "", hat = RED }: { className?: string; hat?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 40 70" className={className}>
      <g stroke={OUTLINE} strokeWidth="1" strokeLinejoin="round">
        <rect x="9" y="64" width="9" height="6" rx="2" fill="#4a2c17" />
        <rect x="22" y="64" width="9" height="6" rx="2" fill="#4a2c17" />
        <path d="M11 50 L29 50 L31 66 L9 66 Z" fill={hat} />
        <polygon points="21,1 32,34 9,34" fill={hat} />
        <rect x="7" y="31" width="26" height="6" rx="3" fill="#f1f5f9" />
        <path d="M10 37 Q7 56 20 65 Q33 56 30 37 Z" fill="#fafafa" />
      </g>
      <circle cx="20" cy="41" r="4" fill="#e8806a" stroke={OUTLINE} strokeWidth="1" />
      <circle cx="18.6" cy="39.6" r="1" fill="#ffffff" fillOpacity="0.7" />
    </svg>
  );
}

/** Wrapped gift: box, lid, ribbon and a small bow. */
function Gift({ className = "", box = RED, ribbon = GOLD }: { className?: string; box?: string; ribbon?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 30 28" className={className}>
      <g stroke={OUTLINE} strokeWidth="1" strokeLinejoin="round">
        <rect x="2" y="12" width="26" height="15" fill={box} />
        <rect x="0.5" y="8" width="29" height="6" rx="1" fill={box} />
        <rect x="13" y="8" width="4" height="19" fill={ribbon} />
        <ellipse cx="10.5" cy="5.5" rx="4.5" ry="3" fill={ribbon} />
        <ellipse cx="19.5" cy="5.5" rx="4.5" ry="3" fill={ribbon} />
      </g>
      <circle cx="15" cy="6.5" r="2" fill={ribbon} stroke={OUTLINE} strokeWidth="1" />
    </svg>
  );
}

const BANK_TOP = "M0 30 Q4 13 40 11 Q90 5 160 10 T300 9 T450 12 T600 7 T760 11 T900 8 T1050 12 Q1190 10 1200 30";
const DRIFT_TOP = "M0 34 Q2 17 24 15 Q36 9 50 14 T96 12 Q120 4 150 11 T200 13 Q225 9 250 14";

/**
 * Seasonal scene fixed at the foot of the content area (between the sidebar and the right garland from `md`): a low snow
 * mound with trees, gnomes, gifts and the snowman, bunched toward both ends so the middle stays
 * clear. Transparent between the figures and below dialogs and the sidebar garland. Season CSS adds
 * matching bottom padding to <main>, so the last content scrolls fully above it.
 */
export function ChristmasScene() {
  return (
    <div aria-hidden className="xmas pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[62px] md:left-[calc(15rem+var(--xmas-overhang)+0.5rem)] md:right-[30px] md:h-[102px] print:hidden" style={{ "--xmas-overhang": `${GARLAND_OVERHANG_PX}px` } as CSSProperties}>
      {/* Snow bank: white, a flat cool shadow step in its lower part, a darker cool outline on top. */}
      <svg focusable="false" viewBox="0 0 1200 30" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[18px] w-full md:h-[30px]">
        <clipPath id="xmas-bank-clip">
          <path d={`${BANK_TOP} Z`} />
        </clipPath>
        <path d={`${BANK_TOP} Z`} fill="#ffffff" />
        <path d="M0 30 L0 18 Q90 13 200 18 T420 17 T640 19 T860 16 T1050 18 T1200 16 L1200 30 Z" fill="#c5d8e6" clipPath="url(#xmas-bank-clip)" />
        <path d={BANK_TOP} fill="none" stroke="#7a94a8" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>

      {/* Left end. */}
      <Gnome hat={RED} className="absolute bottom-[14px] md:bottom-[22px] left-2.5 h-[46px] md:h-[72px]" />
      <MiniTree className="absolute bottom-[14px] md:bottom-[22px] left-[46px] h-[52px] md:left-[62px] md:h-[84px]" />
      <Gift className="absolute bottom-[14px] md:bottom-[22px] left-[82px] h-[16px] md:left-[116px] md:h-[24px]" />
      <Gnome hat="#1f6b3a" className="absolute bottom-[14px] md:bottom-[22px] left-[146px] hidden h-[58px] md:block" />
      <MiniTree swap className="absolute bottom-[14px] md:bottom-[22px] left-[196px] hidden h-[50px] md:block" />

      {/* Right end. */}
      <Snowman className="absolute right-2 bottom-[14px] md:bottom-[22px] h-[46px] md:right-4 md:h-[68px]" />
      <MiniTree swap className="absolute right-[44px] bottom-[14px] md:bottom-[22px] h-[50px] md:right-[62px] md:h-[80px]" />
      <Gnome hat={RED} className="absolute right-[78px] bottom-[14px] md:bottom-[22px] h-[42px] md:right-[112px] md:h-[64px]" />
      <Gift box="#1f6b3a" className="absolute right-[150px] bottom-[14px] md:bottom-[22px] hidden h-[26px] md:block" />
      <Gift box={GOLD} ribbon={RED} className="absolute right-[186px] bottom-[14px] md:bottom-[22px] hidden h-[20px] md:block" />
      <MiniTree className="absolute right-[222px] bottom-[14px] md:bottom-[22px] hidden h-[46px] md:block" />

      {/* Drifts piled around the bases, drawn over the figures so they look planted in the snow. */}
      <svg focusable="false" viewBox="0 0 250 34" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-5 w-[112px] md:h-[34px] md:w-[250px]">
        <clipPath id="xmas-drift-l">
          <path d={`${DRIFT_TOP} Z`} />
        </clipPath>
        <path d={`${DRIFT_TOP} Z`} fill="#ffffff" />
        <path d="M0 34 L0 24 Q60 19 120 24 T250 23 L250 34 Z" fill="#c5d8e6" clipPath="url(#xmas-drift-l)" />
        <path d={DRIFT_TOP} fill="none" stroke="#7a94a8" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg focusable="false" viewBox="0 0 250 34" preserveAspectRatio="none" className="absolute right-0 bottom-0 h-5 w-[112px] -scale-x-100 md:h-[34px] md:w-[300px]">
        <clipPath id="xmas-drift-r">
          <path d={`${DRIFT_TOP} Z`} />
        </clipPath>
        <path d={`${DRIFT_TOP} Z`} fill="#ffffff" />
        <path d="M0 34 L0 24 Q60 19 120 24 T250 23 L250 34 Z" fill="#c5d8e6" clipPath="url(#xmas-drift-r)" />
        <path d={DRIFT_TOP} fill="none" stroke="#7a94a8" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** Deterministic integer generator (same output on server and client). */
function lcg(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

/** Needle strokes along the top edge of the sign, one path per green. */
function signNeedles() {
  const rand = lcg(11);
  const paths = { dark: "", mid: "", light: "" };
  for (const layer of ["dark", "mid", "light"] as const) {
    for (let i = 0; i < (layer === "light" ? 34 : 52); i++) {
      const x = 10 + rand() * 230;
      const y = 19 + (rand() - 0.5) * 3;
      const up = rand() < 0.5 ? -1 : 1;
      const angle = (rand() - 0.5) * 2.2;
      const len = layer === "light" ? 5 + rand() * 4 : 7 + rand() * 5;
      const x2 = x + Math.sin(angle) * len;
      const y2 = y + up * Math.cos(angle) * len;
      paths[layer] += `M${x.toFixed(1)} ${y.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
  }
  return paths;
}
const SIGN_NEEDLES = signNeedles();

const SIGN_BULBS = [
  { x: 56, y: 27, color: "#e11d2e" },
  { x: 100, y: 29, color: "#2563eb" },
  { x: 150, y: 28, color: "#facc15" },
  { x: 196, y: 27, color: "#16a34a" },
] as const;

/**
 * "Felices Fiestas" board hung from two gold cords, with a pine sprig, baubles and blinking bulbs
 * across its top edge. Shown only in season and only from `xl`, in the middle of the page header
 * (the season CSS turns the header into three columns there). Decorative.
 */
export function FestiveSign() {
  return (
    <div aria-hidden className="xmas xmas-sign pointer-events-none hidden w-[250px] shrink-0 -rotate-2 print:hidden xl:block">
      <svg focusable="false" viewBox="0 0 250 68" className="block w-full">
        <g fill="none" stroke="#d9a42a" strokeWidth="1.6" strokeLinecap="round">
          <path d="M48 19 L125 3 L202 19" />
        </g>
        <circle cx="125" cy="3" r="2.6" fill="#e0a82e" stroke={OUTLINE} strokeWidth="0.8" />
        <rect x="8" y="17" width="234" height="49" rx="9" fill="#b3122a" stroke="#7a0b1a" strokeWidth="1.5" />
        <rect x="13" y="22" width="224" height="39" rx="6" fill="none" stroke="#8f0d20" strokeWidth="2" />
        <text x="125" y="50" textAnchor="middle" fontSize="23" fontWeight="800" fill="#fff6e3" style={{ letterSpacing: "0.01em" }}>
          Felices Fiestas
        </text>
        <rect x="6" y="14.5" width="238" height="8" rx="4" fill="#173f20" />
        <g strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d={SIGN_NEEDLES.dark} stroke={PINE_DARK} />
          <path d={SIGN_NEEDLES.mid} stroke={PINE_MID} />
          <path d={SIGN_NEEDLES.light} stroke={PINE_LIGHT} />
        </g>
        <g stroke={OUTLINE} strokeWidth="0.8">
          <circle cx="30" cy="22" r="5.5" fill={RED} />
          <circle cx="78" cy="25" r="5" fill={GOLD} />
          <circle cx="124" cy="22" r="5.5" fill={RED} />
          <circle cx="174" cy="25" r="5" fill={GOLD} />
          <circle cx="218" cy="22" r="5.5" fill={RED} />
        </g>
        {SIGN_BULBS.map((b, i) => (
          <g key={b.x}>
            <rect x={b.x - 2} y={b.y - 5} width="4" height="3" fill="#14532d" />
            <ellipse cx={b.x} cy={b.y} rx="3.4" ry="4.6" fill={b.color} stroke={OUTLINE} strokeWidth="0.8" className="xmas-blink" style={{ "--i": i * 2 + 1 } as CSSProperties} />
          </g>
        ))}
      </svg>
    </div>
  );
}

const FLAKES = [
  { x: 4, size: 5, fall: 11, delay: 0, drift: 18 },
  { x: 11, size: 3, fall: 14, delay: 3, drift: -14 },
  { x: 19, size: 4, fall: 9, delay: 6, drift: 22 },
  { x: 27, size: 6, fall: 13, delay: 1, drift: -20 },
  { x: 36, size: 3, fall: 12, delay: 8, drift: 12 },
  { x: 44, size: 5, fall: 10, delay: 4, drift: -18 },
  { x: 52, size: 4, fall: 15, delay: 7, drift: 16 },
  { x: 60, size: 3, fall: 9, delay: 2, drift: -12 },
  { x: 68, size: 6, fall: 12, delay: 9, drift: 20 },
  { x: 76, size: 4, fall: 14, delay: 5, drift: -16 },
  { x: 84, size: 5, fall: 10, delay: 10, drift: 14 },
  { x: 91, size: 3, fall: 13, delay: 3, drift: -22 },
  { x: 96, size: 4, fall: 11, delay: 6, drift: 10 },
] as const;

/** Falling snow: CSS-only flakes animated with transform, behind the content and ignoring the pointer. */
export function Snowfall() {
  return (
    <div aria-hidden className="xmas pointer-events-none absolute inset-0 z-0 overflow-hidden print:hidden">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="xmas-flake"
          style={
            {
              left: `${f.x}%`,
              width: f.size,
              height: f.size,
              animationDuration: `${f.fall}s`,
              animationDelay: `-${f.delay}s`,
              "--drift": `${f.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
