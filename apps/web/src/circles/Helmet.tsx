const STRIPES = ["#d7142a", "#2456d6", "#ffc72c", "#1c9c6b", "#8a3ffc", "#ff7a1a"];

/** Everyone in a circle wears a helmet of the same kind as the rider’s, with a stripe of their own. */
export function Helmet({ name, nth, you }: { name: string; nth: number; you: boolean }) {
  const stripe = STRIPES[nth % STRIPES.length];
  return (
    <span className="helmet">
      <svg viewBox="0 0 64 60" aria-hidden="true">
        <path
          d="M6 34C6 15 18 4 34 4s26 11 26 27c0 14-7 25-22 25H22C12 56 6 47 6 34Z"
          fill="#fff"
          stroke="#10235a"
          strokeWidth="4"
        />
        <path d="M20 8c-6 4-11 12-11 24l10-2c0-10 4-18 11-24Z" fill={stripe} />
        <path d="M30 24c0-3 2-5 5-5h20c4 3 5 8 5 13s-3 8-7 8H40c-6 0-10-6-10-16Z" fill="#10235a" />
        <path d="M38 24h12" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      </svg>
      {you ? <b>You</b> : <b translate="no">{name}</b>}
    </span>
  );
}
