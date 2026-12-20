import type { Hue } from "@/lib/hues";

// A photo when we have one, otherwise a deliberate placeholder derived from the
// recipe's hue: soft field and the first letter in the display face.
export function DishArt({
  imageUrl,
  title,
  hue,
  tall,
}: {
  imageUrl?: string | null;
  title: string;
  hue: Hue;
  tall?: boolean;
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
          tall
            ? // detail / vote: show the whole photo, no crop, capped height
              "block max-h-[70vh] w-full object-contain"
            : // library tiles: gentle 4:3 crop instead of a tight zoom
              "block aspect-[4/3] w-full bg-rule2 object-cover"
        }
      />
    );
  }
  return <Placeholder title={title} hue={hue} className={tall ? "aspect-[16/9] text-5xl" : "aspect-[4/3] text-4xl"} />;
}

// Small square version for rows: week slots, proposals, pickers.
export function DishThumb({ imageUrl, title, hue, className = "" }: { imageUrl?: string | null; title: string; hue: Hue; className?: string }) {
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" loading="lazy" decoding="async" className={`shrink-0 rounded-xl bg-rule2 object-cover ${className}`} />;
  }
  return <Placeholder title={title} hue={hue} className={`shrink-0 rounded-xl text-xl ${className}`} />;
}

function Placeholder({ title, hue, className }: { title: string; hue: Hue; className: string }) {
  return (
    <div aria-hidden className={`flex items-center justify-center font-display font-bold ${className}`} style={{ background: hue.soft, color: hue.text }}>
      {title.trim()[0]?.toUpperCase() ?? "?"}
    </div>
  );
}
