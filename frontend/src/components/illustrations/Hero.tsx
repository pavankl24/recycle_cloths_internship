import { Art, C, Heart, Leaf, Shirt, Sparkle, line } from './palette';

/** Landing hero (16:9): a home's open door, a donation box of clothes and household things, a pickup van on its way. */
export function HeroIllustration({ className }: { className?: string }) {
  return (
    <Art
      viewBox="0 0 800 450"
      className={className}
      alt="A cosy home with its door open beside a cardboard box overflowing with folded clothes, a teapot and a book. A small blue van waits to collect it, with hearts floating above."
    >
      {/* Soft background shapes */}
      <path d="M58 300C30 170 140 60 300 52c120-6 190 40 300 30 110-10 176 70 160 170-14 92-70 150-200 160H200C120 412 76 370 58 300Z" fill={C.cream2} />
      {/* data-anim hooks: the landing page animates these parts (lib/motion, Landing.tsx). */}
      <g data-anim="sun" className="cursor-pointer">
      <circle cx="660" cy="96" r="42" fill={C.saffronLight} {...line} />
      <path data-anim="rays" d="M612 96h-22M730 96h-20M660 40V24M660 168v-12M626 62l-12-12M706 142l-10-10M696 60l12-12M620 134l-10 10" stroke={C.ink} strokeWidth={3} strokeLinecap="round" />
      </g>
      <ellipse cx="410" cy="392" rx="330" ry="18" fill={C.cream3} />

      {/* House */}
      <g data-anim="house" className="cursor-pointer">
      <path d="M118 182 238 92l120 90" fill="none" {...line} />
      <path d="M104 190 238 84l134 106-14 14L238 110 118 204Z" fill={C.clay} {...line} />
      <rect x="132" y="196" width="212" height="190" rx="6" fill={C.paper} {...line} />
      <rect x="152" y="224" width="64" height="58" rx="6" fill={C.saffronLight} {...line} />
      <path d="M184 224v58M152 253h64" {...line} />
      {/* Open door (swings when the house is hovered) */}
      <path d="M248 386V268a34 34 0 0 1 68 0v118Z" fill={C.forest} {...line} />
      <g data-anim="door">
        <path d="M316 386 340 374V276l-24-8" fill={C.forest2} {...line} />
      </g>
      <circle cx="306" cy="330" r="4" fill={C.saffron} />
      {/* Doormat + plant */}
      <rect x="238" y="384" width="88" height="10" rx="5" fill={C.clayLight} {...line} />
      <path d="M150 386h44l-6-44h-32Z" fill={C.clay} {...line} />
      <Leaf x={170} y={346} r={-30} s={0.9} />
      <Leaf x={174} y={346} r={20} s={0.75} fill={C.forest} />
      </g>

      {/* Donation box */}
      <g data-anim="box" className="cursor-pointer">
        <path d="M402 268 382 236l70-14 16 34Z" fill={C.cardDark} {...line} />
        <path d="M560 268l26-30-74-12-20 32Z" fill={C.cardDark} {...line} />
        <Shirt x={448} y={238} s={1.25} fill={C.forest2} />
        <Shirt x={508} y={232} s={1.1} fill={C.clay} />
        {/* Teapot */}
        <g transform="translate(472 192)">
          {/* spout */}
          <path d="M-20 10-40-8l-4 4 18 22Z" fill={C.saffron} {...line} />
          {/* handle */}
          <path d="M20 0c16-4 20 18 4 22" fill="none" {...line} strokeWidth={5} />
          <path d="M20 0c16-4 20 18 4 22" fill="none" stroke={C.saffron} strokeWidth={2} strokeLinecap="round" />
          {/* body */}
          <path d="M-24 22c-4-22 8-34 24-34s28 12 24 34Z" fill={C.saffron} {...line} />
          <path d="M-12-10h24" {...line} />
          <circle cx="0" cy="-17" r="5" fill={C.forest} {...line} />
        </g>
        {/* Book */}
        <path d="M528 214 566 206 572 238 534 246Z" fill={C.sage} {...line} />
        <path d="M536 222 562 216" stroke={C.ink} strokeWidth={2} strokeLinecap="round" />
        <rect x="402" y="262" width="158" height="124" rx="8" fill={C.card} {...line} />
        <path d="M402 296h158" stroke={C.cardDark} strokeWidth={5} />
        <Heart x={466} y={316} s={1.3} fill={C.clay} />
      </g>

      {/* Dashed route to the van */}
      <path data-anim="route" d="M572 330c30 0 30-34 60-34" fill="none" stroke={C.forest2} strokeWidth={3} strokeDasharray="2 9" strokeLinecap="round" />

      {/* Van */}
      <g data-anim="van" className="cursor-pointer">
        <path d="M600 386V300c0-10 8-18 18-18h86c8 0 14 4 18 10l24 38c3 5 4 10 4 15v41Z" fill={C.forest} {...line} />
        <path d="M712 300h-26v34h48Z" fill={C.mint} {...line} />
        <rect x="620" y="306" width="54" height="34" rx="6" fill={C.paper} {...line} />
        <Heart x={635} y={312} s={1} fill={C.clay} />
        <circle cx="636" cy="388" r="18" fill={C.ink} />
        <circle cx="636" cy="388" r="7" fill={C.cream3} />
        <circle cx="722" cy="388" r="18" fill={C.ink} />
        <circle cx="722" cy="388" r="7" fill={C.cream3} />
        <rect x="738" y="354" width="12" height="8" rx="3" fill={C.saffron} {...line} strokeWidth={2} />
      </g>

      {/* Floating hearts & sparkles */}
      {/* Burst hearts: hidden until a click on the house or box sends them flying. */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i} data-anim="burst" opacity={0}>
          <Heart x={468} y={300} s={0.7} fill={i % 2 ? C.clayLight : C.clay} />
        </g>
      ))}
      <g data-anim="float">
        <Heart x={420} y={128} s={1.1} />
      </g>
      <g data-anim="float">
        <Heart x={540} y={150} s={0.8} fill={C.clayLight} />
      </g>
      <g data-anim="twinkle">
        <Sparkle x={392} y={176} s={0.9} />
      </g>
      <g data-anim="twinkle">
        <Sparkle x={604} y={210} s={0.7} fill={C.sage} />
      </g>
      <g data-anim="twinkle">
        <Sparkle x={92} y={120} s={0.8} />
      </g>
    </Art>
  );
}
