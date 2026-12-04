const WORDS = [
  "Damask Rose", "Oud", "Bergamot", "Sandalwood", "Jasmine", "Amber",
  "Vanilla", "Vetiver", "Saffron", "Sea Salt", "Cedar", "Neroli",
];

/** Slowly scrolling strip of fragrance notes (pure CSS). */
export function NotesMarquee() {
  const row = [...WORDS, ...WORDS];
  return (
    <div className="relative my-8 overflow-hidden border-y py-3" aria-hidden="true">
      <div className="marquee-track flex w-max gap-10 whitespace-nowrap">
        {row.map((w, i) => (
          <span
            key={i}
            className="flex items-center gap-10 font-heading text-lg italic text-muted-foreground"
          >
            {w}
            <span className="size-1.5 rounded-full bg-foreground/30" />
          </span>
        ))}
      </div>
    </div>
  );
}
