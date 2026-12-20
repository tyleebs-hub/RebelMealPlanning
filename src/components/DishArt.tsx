import type { ReactNode } from "react";
import type { Hue } from "@/lib/hues";
import { dishKind, type DishKind } from "@/lib/dish-kind";

// A photo when we have one. Otherwise a small drawing of roughly what the dish
// is (taco, soup, fish...), read from its name, in the recipe's hue, so a week
// with and without photos still looks like one set.
export function DishArt({
  imageUrl,
  title,
  hue,
  tall,
  banner,
  mealTypes,
}: {
  imageUrl?: string | null;
  title: string;
  hue: Hue;
  tall?: boolean;
  banner?: boolean; // fixed 16:9 crop: lists where photo and drawn cards sit together
  mealTypes?: readonly string[];
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={title}
        loading={tall ? undefined : "lazy"}
        decoding="async"
        className={
          banner
            ? "block aspect-[16/9] w-full bg-rule2 object-cover"
            : tall
            ? // detail / vote: show the whole photo, no crop, capped height
              "block max-h-[70vh] w-full object-contain"
            : // library tiles: gentle 4:3 crop instead of a tight zoom
              "block aspect-[4/3] w-full bg-rule2 object-cover"
        }
      />
    );
  }
  return <Placeholder title={title} hue={hue} mealTypes={mealTypes} className={tall || banner ? "aspect-[16/9]" : "aspect-[4/3]"} />;
}

// Small square version for rows: week slots, proposals, pickers.
export function DishThumb({
  imageUrl,
  title,
  hue,
  className = "",
  mealTypes,
}: {
  imageUrl?: string | null;
  title: string;
  hue: Hue;
  className?: string;
  mealTypes?: readonly string[];
}) {
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" loading="lazy" decoding="async" className={`shrink-0 rounded-xl bg-rule2 object-cover ${className}`} />;
  }
  return <Placeholder title={title} hue={hue} mealTypes={mealTypes} className={`shrink-0 rounded-xl ${className}`} />;
}

function Placeholder({ title, hue, mealTypes, className }: { title: string; hue: Hue; mealTypes?: readonly string[]; className: string }) {
  return (
    <div aria-hidden className={`flex items-center justify-center overflow-hidden ${className}`} style={{ background: hue.soft, color: hue.text }}>
      <DishGlyph kind={dishKind(title, mealTypes)} fill={hue.bg} />
    </div>
  );
}

// One drawing per kind of dish, on a 48 grid: round strokes in the hue's text
// color, shapes washed with the hue's solid. Sized to its box, within limits,
// so it reads at 44px in a row and doesn't balloon on a wide card.
export function DishGlyph({ kind, fill }: { kind: DishKind; fill: string }) {
  const f = { fill, fillOpacity: 0.26 }; // washed shape
  const d = { fill, fillOpacity: 0.55 }; // deeper accent
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[64%] max-h-24 min-h-7 w-auto"
    >
      {GLYPHS[kind](f, d)}
    </svg>
  );
}

type Wash = { fill: string; fillOpacity: number };
const STEAM = "M17 6.500c-1.600 1.800 1.600 3.400 0 5.500M24 4.500c-1.600 1.800 1.600 3.400 0 5.500M31 6.500c-1.600 1.800 1.600 3.400 0 5.500";
const BOWL = "M7 22h34c0 9.400-7.600 17-17 17S7 31.400 7 22z";
const dots = (pts: [number, number][]) => pts.map(([x, y]) => `M${x} ${y}h.01`).join("");

const GLYPHS: Record<DishKind, (f: Wash, d: Wash) => ReactNode> = {
  soup: (f) => (
    <>
      <path d={STEAM} />
      <path d={BOWL} {...f} />
      <path d="M12 27.500c3.500 1.500 20.500 1.500 24 0M18 42h12" />
    </>
  ),
  noodles: (f) => (
    <>
      <path d="M26 21 37 5M31 21 42 8" />
      <path d="M11 22c0-5 7-5 7 0M18 22c0-6.500 8-6.500 8 0" />
      <path d={BOWL} {...f} />
      <path d="M18 42h12" />
    </>
  ),
  ricebowl: (f, d) => (
    <>
      <path d="M10 22c.8-8 6.500-12.500 14-12.500S37.200 14 38 22z" {...d} />
      <path d={dots([[19, 17], [24, 14], [29, 17], [24, 19]])} strokeWidth="2.600" />
      <path d={BOWL} {...f} />
      <path d="M18 42h12" />
    </>
  ),
  salad: (f, d) => (
    <>
      <path d="M17 22c-5-5-4-11.500 2-14 3.500 5 3 10-2 14z" {...d} />
      <path d="M27 22c-.5-7 3-11.500 10-12 .8 6.500-2.500 11-10 12z" {...d} />
      <circle cx="24" cy="16.500" r="3.200" {...d} />
      <path d={BOWL} {...f} />
      <path d="M18 42h12" />
    </>
  ),
  taco: (f, d) => (
    <>
      <path d="M9.500 24.500a4.600 4.600 0 0 1 7.500-6.500 4.900 4.900 0 0 1 8.200-2.700 4.900 4.900 0 0 1 8.300 3.400 4.600 4.600 0 0 1 5 6" {...d} />
      <path d="M6.500 35a17.500 17.500 0 0 1 35 0z" {...f} />
      <path d={dots([[16, 29], [24, 25], [31, 30], [22, 31.5]])} strokeWidth="2.600" />
    </>
  ),
  burger: (f, d) => (
    <>
      <path d="M8 20.500C8 13 15 8 24 8s16 5 16 12.500z" {...f} />
      <path d={dots([[18, 14], [24, 12], [30, 14.500]])} strokeWidth="2.400" />
      <path d="M7 25c2.800 2.400 5.700 2.400 8.500 0s5.700-2.400 8.500 0 5.700 2.400 8.500 0 5.700-2.400 8.500 0" />
      <rect x="8" y="29" width="32" height="5.500" rx="2.750" {...d} />
      <path d="M9 38.500h30v.5a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" {...f} />
    </>
  ),
  pizza: (f, d) => (
    <>
      <path d="M24 43 7 12.500c11-5.500 23-5.500 34 0z" {...f} />
      <path d="M10.500 18.500c9-4 18-4 27 0" />
      <circle cx="19.500" cy="24" r="2.600" {...d} />
      <circle cx="28.500" cy="25.500" r="2.600" {...d} />
      <circle cx="23.500" cy="32.500" r="2.200" {...d} />
    </>
  ),
  sandwich: (f, d) => (
    <>
      <path d="M12 9.500c-5 0-7 6.500-2.500 9.500v17a2.500 2.500 0 0 0 2.500 2.500h24a2.500 2.500 0 0 0 2.500-2.500V19c4.500-3 2.500-9.500-2.500-9.500z" {...f} />
      <path d="M15.500 15c-1.500 0-2 2-.5 3v14.500h18V18c1.500-1 1-3-.5-3z" {...d} />
      <path d="M7 43c2.800 2 5.700 2 8.500 0s5.700-2 8.500 0 5.700 2 8.500 0 5.700-2 8.500 0" />
    </>
  ),
  pasta: (f, d) => (
    <>
      <circle cx="24" cy="25" r="17" {...f} />
      <path d="M21 25a3 3 0 0 0 6 0 6 6 0 0 0-12 0 9 9 0 0 0 18 0 11 11 0 0 0-9-10.800" />
      <circle cx="33.500" cy="13" r="3" {...d} />
    </>
  ),
  casserole: (f, d) => (
    <>
      <path d={STEAM} />
      <path d="M8 23c2.200-4.500 5.500-4.500 8-1 2.200-4.500 6-4.500 8 0 2.200-4.500 6-4.500 8-1 2.200-3.500 5.500-3 8 2z" {...d} />
      <path d="M8 23h32v9a7 7 0 0 1-7 7H15a7 7 0 0 1-7-7z" {...f} />
      <path d="M8 27H4M40 27h4" />
    </>
  ),
  pot: (f, d) => (
    <>
      <path d="M24 11V8" />
      <path d="M12 20c1-5.500 5.800-9 12-9s11 3.500 12 9z" {...d} />
      <path d="M8 20h32" />
      <path d="M10 20h28v13a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" {...f} />
      <path d="M10 26H5.500M38 26h4.500" />
    </>
  ),
  fish: (f) => (
    <>
      <path d="M5 24c6.500-9.500 19-11 28.500-2.500L41 16v16l-7.500-5.500C24 35 11.500 33.500 5 24z" {...f} />
      <path d="M18.500 18.500c2.200 3.400 2.200 7.600 0 11" />
      <path d="M12.500 22.500h.01" strokeWidth="2.800" />
    </>
  ),
  shrimp: (f) => (
    <>
      <path d="M35 13c3-3 6-3.500 8.500-2" />
      <path d="M35 13C26 7 11 12 11 26c0 8 6 13.500 13.500 12.500l1-7.500c-3 0-5-2-5-5 0-6 7-9.500 12.500-6.500z" {...f} />
      <path d="M22 13.500l2.500 5.500M15 19l5.500 3.500M12 28l8.500-1.500M16.500 35.500l5-5M24.500 38.500l-4 4M24.500 38.500l1.500 5" />
      <path d="M31.500 15.500h.01" strokeWidth="2.800" />
    </>
  ),
  chicken: (f) => (
    <>
      <path d="M18 31.500c-4-4.500-4-11.500 1-17 5.500-6 14-6.500 19-1.500s4.500 13.500-1.500 19c-5.500 5-12.500 5-17 1z" {...f} />
      <path d="M18.500 31 12 37.500" strokeWidth="3.400" />
      <circle cx="9" cy="36.500" r="2.800" />
      <circle cx="12.500" cy="40" r="2.800" />
      <path d="M30 14.500c3 .5 5.500 3 6 6" />
    </>
  ),
  sausage: (f) => (
    <g transform="rotate(-24 24 24)">
      <rect x="6" y="17" width="36" height="14" rx="7" {...f} />
      <path d="M6 24H2.500M42 24h3.500M16 20.500v7M24 20.500v7M32 20.500v7" />
    </g>
  ),
  meat: (f, d) => (
    <>
      <path d="M8 21c0-7.500 7-12.500 16-12.500S41 13.500 41 23s-7 16.500-16.500 16.500c-5 0-7.500-3-10.500-6.500S8 27 8 21z" {...f} />
      <path d="M14.500 20c4 1.200 8.500 1 12.500-1M20.500 20.500c0 4.500 1 8 3.500 11" strokeWidth="3.400" {...d} fill="none" />
      <path d="M31 21.500l3 1.500M30 28.500l3-.5" />
    </>
  ),
  egg: (f, d) => (
    <>
      <path d="M24 7c6 0 8.500 4 12.500 7s6 8.500 3 13.500-6.500 5-10.500 9-11.500 2.500-15-2-7.500-6-6.500-12.500S13 15.500 16 11.500 20 7 24 7z" {...f} />
      <circle cx="24" cy="24" r="6.500" {...d} />
    </>
  ),
  bread: (f) => (
    <>
      <path d="M7 22.500C7 16 12.500 12 24 12s17 4 17 10.500c0 2-1 3.500-2.500 4.200V36a2.500 2.500 0 0 1-2.500 2.500H12A2.500 2.500 0 0 1 9.500 36v-9.300C8 26 7 24.500 7 22.500z" {...f} />
      <path d="M16.500 18.500l3 4.500M23 17.500l3 4.500M29.500 18.500l3 4.500" />
    </>
  ),
  pancakes: (f, d) => (
    <>
      <rect x="20.500" y="8.500" width="8" height="5.500" rx="1.500" {...d} />
      <rect x="9" y="14" width="30" height="7.500" rx="3.750" {...f} />
      <rect x="7.500" y="21.500" width="33" height="7.500" rx="3.750" {...f} />
      <rect x="9" y="29" width="30" height="7.500" rx="3.750" {...f} />
      <path d="M33 21.500v4.500M5 40.500h38" />
    </>
  ),
  cake: (f, d) => (
    <>
      <circle cx="24" cy="8" r="2.600" {...d} />
      <path d="M11.500 26.500c-1.500-5 2-8 5-8 0-5 3.500-8 7.500-8s7.500 3 7.500 8c3 0 6.500 3 5 8z" {...d} />
      <path d="M13 26.500h22l-3 14H16z" {...f} />
      <path d="M20 26.500l1 14M28 26.500l-1 14" />
    </>
  ),
  cookie: (f) => (
    <>
      <circle cx="24" cy="24" r="16.500" {...f} />
      <path d={dots([[18, 17.500], [28, 15], [32, 24], [20, 27], [27, 32], [15, 23.500]])} strokeWidth="3.400" />
    </>
  ),
  drink: (f, d) => (
    <>
      <path d="M27.500 20 32 5.500h6" />
      <path d="M13 12h22l-3 29H16z" {...f} />
      <path d="M14 21h20l-2.100 20H16.100z" {...d} stroke="none" />
      <path d="M14 21h20" />
    </>
  ),
  veg: (f, d) => (
    <>
      <path d="M24 26v15M24 33l-5-4M24 36l5-4" />
      <circle cx="16" cy="19" r="6.500" {...d} />
      <circle cx="32" cy="19" r="6.500" {...d} />
      <circle cx="24" cy="13" r="7" {...f} />
      <circle cx="24" cy="22" r="6" {...f} />
    </>
  ),
  plate: (f) => (
    <>
      <circle cx="24" cy="24" r="12.500" {...f} />
      <circle cx="24" cy="24" r="7" />
      <path d="M5.500 12v24M3 12v5.500a2.500 2.500 0 0 0 5 0V12M42.500 12v24M42.500 12c-3 2.500-3.500 8.500-1.500 13h1.500" />
    </>
  ),
};
