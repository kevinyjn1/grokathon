const LEG_CSS = `
.leg-title { animation: leg-title-in 600ms ease; }
@keyframes leg-title-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .leg-title { animation: none; }
}
`;

export function LegTitle({ leg }: { leg: string }) {
  return (
    <>
      <p key={leg} className="leg-title inline-block max-w-full rounded-card bg-canvas px-4 py-2 text-headline font-semibold" data-preview-leg>
        {leg}
      </p>
      <style>{LEG_CSS}</style>
    </>
  );
}
