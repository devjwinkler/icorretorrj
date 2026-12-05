import type { PropertyPhoto } from "../data/properties.mock";
import Icon from "./Icon";

const artworkStyles = {
  sand: "from-highlight-soft via-highlight/70 to-highlight-strong",
  blue: "from-primary-soft via-primary/70 to-primary-strong",
  sage: "from-success-soft via-success/70 to-success-strong",
  rose: "from-warning-soft via-warning/70 to-warning-strong",
} satisfies Record<NonNullable<PropertyPhoto["artwork"]>, string>;

export default function PropertyPhoto({
  photo,
  className = "aspect-video",
}: {
  photo: PropertyPhoto;
  className?: string;
}) {
  if (photo.url) {
    return (
      <img
        src={photo.url}
        alt={photo.caption}
        className={`w-full rounded-xl object-cover ${className}`}
      />
    );
  }

  const artwork = photo.artwork ?? "sand";

  return (
    <div
      role="img"
      aria-label={`Foto ilustrativa do imóvel: ${photo.caption}`}
      className={`relative isolate flex items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${artworkStyles[artwork]} ${className}`}
    >
      <div className="absolute -right-7 -top-10 size-32 rounded-full border border-on-primary/25" />
      <div className="absolute -bottom-12 -left-8 size-36 rounded-full border border-on-primary/25" />
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-primary-strong/30 to-transparent" />
      <span className="relative flex size-14 items-center justify-center rounded-2xl border border-on-primary/30 bg-on-primary/20 text-on-primary shadow-lg backdrop-blur-sm">
        <Icon name="building" className="size-7" strokeWidth={1.5} />
      </span>
      <span className="absolute bottom-3 left-3 rounded-md bg-primary-strong/40 px-2.5 py-1 text-[10px] font-semibold text-on-primary backdrop-blur-sm">
        {photo.caption}
      </span>
      <span className="absolute right-3 top-3 rounded-md bg-primary-strong/40 px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-on-primary">
        Ilustrativa
      </span>
    </div>
  );
}
