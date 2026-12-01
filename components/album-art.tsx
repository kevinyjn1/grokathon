const ART: Record<string, string> = {
  "soft-landing": "linear-gradient(150deg, #F0C14B 0%, #C46A32 42%, #1B263C 100%)",
  "still-water": "linear-gradient(160deg, #9FD0DE 0%, #1D4E63 50%, #0B1220 100%)",
  "window-down": "linear-gradient(145deg, #F0C14B 0%, #E07A3D 40%, #5C2A3E 100%)",
};

export function AlbumArt({ soundtrackId, name }: { soundtrackId: string | null; name: string | null }) {
  const gradient = (soundtrackId && ART[soundtrackId]) || "linear-gradient(145deg, #1B263C, #0B1220)";
  return (
    <div
      className="size-24 shrink-0 rounded-card border border-line"
      style={{ background: gradient }}
      role="img"
      aria-label={name ? `${name} cover` : "No soundtrack"}
    />
  );
}

export function DriverAvatar({ name }: { name: string }) {
  return (
    <span
      className="grid size-12 shrink-0 place-items-center rounded-full border border-line bg-raised font-display text-title text-maize"
      aria-hidden
    >
      {name.slice(0, 1)}
    </span>
  );
}
