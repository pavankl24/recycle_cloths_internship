import { Art, C, Heart, Leaf, Shirt, Sparkle, line } from './palette';

/** How it works, step 1: listing items on a checklist. */
export function StepListItems({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 320 240" className={className} alt="A clipboard checklist with a folded shirt, a cup and a book, two items ticked off.">
      <circle cx="160" cy="124" r="104" fill={C.mint} />
      <rect x="96" y="40" width="128" height="170" rx="12" fill={C.paper} {...line} />
      <rect x="128" y="30" width="64" height="22" rx="8" fill={C.saffron} {...line} />
      {[78, 122, 166].map((y, i) => (
        <g key={y}>
          <rect x="112" y={y} width="22" height="22" rx="6" fill={i < 2 ? C.forest2 : C.paper} {...line} strokeWidth={2.5} />
          {i < 2 && <path d={`M117 ${y + 11}l5 5 8-10`} fill="none" stroke={C.paper} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
          <path d={`M146 ${y + 8}h54M146 ${y + 17}h34`} stroke={C.cream3} strokeWidth={5} strokeLinecap="round" />
        </g>
      ))}
      <Shirt x={252} y={108} s={0.9} fill={C.clay} />
      <g transform="translate(62 150)">
        <path d="M-16-14h32v22a14 14 0 0 1-14 14h-4a14 14 0 0 1-14-14Z" fill={C.saffronLight} {...line} />
        <path d="M16-6c10 0 10 14 0 14" fill="none" {...line} />
      </g>
      <path d="M44 94 74 88 78 114 48 120Z" fill={C.sage} {...line} />
      <Sparkle x={250} y={46} s={0.8} />
    </Art>
  );
}

/** Step 2: choosing a pickup slot (calendar + van). */
export function StepSchedulePickup({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 320 240" className={className} alt="A calendar with one day circled and a small green van driving towards it.">
      <circle cx="160" cy="124" r="104" fill={C.cream2} />
      <rect x="70" y="44" width="150" height="132" rx="14" fill={C.paper} {...line} />
      <path d="M70 80h150" {...line} />
      <path d="M70 58a14 14 0 0 1 14-14h122a14 14 0 0 1 14 14v22H70Z" fill={C.clay} {...line} />
      <path d="M104 36v18M186 36v18" {...line} strokeWidth={4} />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3, 4].map((c) => (
          <rect key={`${r}-${c}`} x={86 + c * 25} y={92 + r * 20} width="14" height="10" rx="3" fill={r === 1 && c === 3 ? C.forest2 : C.cream3} />
        )),
      )}
      <circle cx="168" cy="117" r="16" fill="none" stroke={C.saffron} strokeWidth={4} />
      <g transform="translate(176 150)">
        <path d="M0 52V12C0 6 4 2 10 2h52c5 0 8 2 11 6l14 22c2 3 3 6 3 9v13Z" fill={C.forest} {...line} />
        <path d="M66 12H52v20h28Z" fill={C.mint} {...line} />
        <circle cx="20" cy="54" r="11" fill={C.ink} />
        <circle cx="20" cy="54" r="4" fill={C.cream3} />
        <circle cx="70" cy="54" r="11" fill={C.ink} />
        <circle cx="70" cy="54" r="4" fill={C.cream3} />
        <Heart x={14} y={14} s={0.8} />
      </g>
      <path d="M120 212h40M100 200h30" stroke={C.ink} strokeWidth={3} strokeLinecap="round" opacity={0.35} />
    </Art>
  );
}

/** Step 3: the donation arrives at a community home. */
export function StepDelivered({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 320 240" className={className} alt="A donation box arriving at a community home with a heart-shaped window and a little tree, hearts rising above.">
      <circle cx="160" cy="124" r="104" fill={C.saffronLight} opacity={0.45} />
      <path d="M96 96 168 44l72 52" fill={C.forest2} {...line} />
      <rect x="106" y="92" width="124" height="112" rx="6" fill={C.paper} {...line} />
      <path d="M150 204v-44a18 18 0 0 1 36 0v44Z" fill={C.clay} {...line} />
      <Heart x={156} y={104} s={1} fill={C.saffron} />
      <rect x="120" y="116" width="22" height="22" rx="4" fill={C.mint} {...line} strokeWidth={2.5} />
      <rect x="196" y="116" width="22" height="22" rx="4" fill={C.mint} {...line} strokeWidth={2.5} />
      <g transform="translate(42 150)">
        <rect x="0" y="12" width="64" height="48" rx="6" fill={C.card} {...line} />
        <path d="M0 26h64" stroke={C.cardDark} strokeWidth={4} />
        <path d="M6 12 18 0h28l12 12" fill={C.cardDark} {...line} />
        <Heart x={20} y={32} s={0.8} />
      </g>
      <path d="M268 204v-40" {...line} strokeWidth={4} />
      <circle cx="268" cy="146" r="26" fill={C.forest2} {...line} />
      <Leaf x={280} y={130} r={30} s={0.6} fill={C.sage} />
      <Heart x={150} y={10} s={0.9} />
      <Heart x={190} y={22} s={0.6} fill={C.clayLight} />
      <Sparkle x={250} y={64} s={0.8} />
      <path d="M30 206h260" {...line} />
    </Art>
  );
}
