import { Art, C, Heart, Leaf, Shirt, Sparkle, line } from './palette';

// ── Empty states ────────────────────────────────────────────────────────────

/** No donations yet: an open, empty box with a sprout of hope. */
export function EmptyDonationsArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="An open, empty cardboard box with a small green sprout growing out of it.">
      <ellipse cx="120" cy="160" rx="92" ry="10" fill={C.cream3} />
      <circle cx="120" cy="88" r="70" fill={C.mint} />
      <path d="M64 92 48 70l52-8 8 22Z" fill={C.cardDark} {...line} />
      <path d="M176 92l16-22-52-8-8 22Z" fill={C.cardDark} {...line} />
      <path d="M120 96c0-18 0-30-2-44" fill="none" {...line} />
      <Leaf x={118} y={62} r={-50} s={0.7} />
      <Leaf x={120} y={70} r={30} s={0.6} fill={C.forest} />
      <rect x="64" y="88" width="112" height="70" rx="8" fill={C.card} {...line} />
      <path d="M64 108h112" stroke={C.cardDark} strokeWidth={5} />
      <Sparkle x={194} y={40} s={0.7} />
    </Art>
  );
}

/** No addresses yet: a map pin above a little house on a folded map. */
export function EmptyAddressesArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="A folded paper map with a small house and a terracotta location pin above it.">
      <path d="M28 150 32 64l56-14 64 16 56-14-4 88-56 14-64-16Z" fill={C.paper} {...line} />
      <path d="M88 50l-4 86M152 66l-4 86" stroke={C.ink} strokeWidth={2.5} strokeDasharray="1 8" strokeLinecap="round" />
      <path d="M44 118c30-8 40 10 70 0s40-30 80-18" fill="none" stroke={C.sage} strokeWidth={6} strokeLinecap="round" />
      <path d="M100 112 120 96l20 16v24h-40Z" fill={C.saffronLight} {...line} />
      <path d="M114 136v-12h12v12" fill={C.forest2} {...line} strokeWidth={2.5} />
      <path d="M120 82c-16-16-22-26-22-36a22 22 0 0 1 44 0c0 10-6 20-22 36Z" fill={C.clay} {...line} />
      <circle cx="120" cy="46" r="8" fill={C.paper} {...line} strokeWidth={2.5} />
    </Art>
  );
}

/** No pending verifications: a clipboard with a big tick and a cup of chai. */
export function EmptyQueueArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="A clipboard with a large green tick next to a steaming cup, meaning everything has been reviewed.">
      <circle cx="112" cy="92" r="72" fill={C.cream2} />
      <rect x="62" y="28" width="96" height="128" rx="10" fill={C.paper} {...line} />
      <rect x="88" y="20" width="44" height="18" rx="6" fill={C.forest2} {...line} />
      <path d="M84 96l18 18 34-40" fill="none" stroke={C.forest2} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
      <g transform="translate(184 120)">
        <path d="M-20-14h40v18a18 18 0 0 1-18 18h-4a18 18 0 0 1-18-18Z" fill={C.clay} {...line} />
        <path d="M20-6c12 0 12 16 0 16" fill="none" {...line} />
        <path d="M-6-24c-4-6 4-8 0-14M6-24c-4-6 4-8 0-14" fill="none" stroke={C.ink} strokeWidth={2.5} strokeLinecap="round" opacity={0.6} />
      </g>
      <Sparkle x={42} y={44} s={0.7} />
      <Sparkle x={188} y={46} s={0.5} fill={C.sage} />
    </Art>
  );
}

/** Generic "no results" for searches. */
export function NoResultsArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="A magnifying glass over an empty patch of grass with a single leaf.">
      <ellipse cx="120" cy="150" rx="90" ry="12" fill={C.cream3} />
      <Leaf x={92} y={150} r={-20} s={0.6} />
      <circle cx="132" cy="78" r="42" fill={C.mint} {...line} />
      <circle cx="132" cy="78" r="28" fill={C.paper} {...line} strokeWidth={2.5} />
      <path d="M162 110 192 140" stroke={C.ink} strokeWidth={12} strokeLinecap="round" />
      <path d="M162 110 192 140" stroke={C.clay} strokeWidth={6} strokeLinecap="round" />
    </Art>
  );
}

// ── Verification states ────────────────────────────────────────────────────

/** Pending: an envelope waiting beside an hourglass. */
export function PendingArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="An hourglass with sand falling, next to a sealed envelope, meaning the application is waiting for review.">
      <circle cx="120" cy="92" r="76" fill={C.saffronLight} opacity={0.4} />
      <g transform="translate(86 28)">
        <rect x="-4" y="0" width="64" height="10" rx="4" fill={C.forest} {...line} />
        <rect x="-4" y="118" width="64" height="10" rx="4" fill={C.forest} {...line} />
        <path d="M4 10c0 34 24 40 24 54S4 84 4 118h48c0-34-24-40-24-54s24-20 24-54Z" fill={C.paper} {...line} />
        <path d="M14 104c4-10 10-14 14-14s10 4 14 14v8H14Z" fill={C.saffron} />
        <path d="M28 64v24" stroke={C.saffron} strokeWidth={3} strokeDasharray="2 5" strokeLinecap="round" />
        <path d="M14 24h28c-2 8-8 14-14 18-6-4-12-10-14-18Z" fill={C.saffron} />
      </g>
      <g transform="translate(148 96) rotate(8)">
        <rect x="0" y="0" width="70" height="48" rx="6" fill={C.paper} {...line} />
        <path d="M0 4 35 28 70 4" fill="none" {...line} />
        <circle cx="35" cy="30" r="8" fill={C.clay} {...line} strokeWidth={2.5} />
      </g>
      <Sparkle x={56} y={56} s={0.6} />
    </Art>
  );
}

/** Verified: a rosette badge with a tick, confetti and hearts. */
export function VerifiedArt({ className }: { className?: string }) {
  const confetti = [
    [34, 40, C.clay, 20], [62, 22, C.saffron, -30], [196, 30, C.forest2, 40], [214, 70, C.clay, -10],
    [26, 96, C.sage, 60], [206, 124, C.saffron, 25], [48, 140, C.forest2, -45], [184, 158, C.clayLight, 10],
  ] as const;
  return (
    <Art viewBox="0 0 240 180" className={className} alt="A green rosette badge with a white tick, surrounded by confetti and hearts, celebrating verification.">
      <circle cx="120" cy="88" r="78" fill={C.mint} />
      {confetti.map(([x, y, fill, r], i) => (
        <rect key={i} x={x} y={y} width="12" height="6" rx="2" fill={fill} transform={`rotate(${r} ${x} ${y})`} stroke={C.ink} strokeWidth={1.5} />
      ))}
      <path d="M96 116 82 168l22-10 12 20 8-58Z" fill={C.clay} {...line} />
      <path d="M144 116l14 52-22-10-12 20-8-58Z" fill={C.clay} {...line} />
      <path
        d="M120 26l13 9 16-1 6 15 14 8-3 16 6 15-11 11-2 16-16 4-10 13-15-6-15 6-10-13-16-4-2-16-11-11 6-15-3-16 14-8 6-15 16 1Z"
        fill={C.forest2}
        {...line}
      />
      <circle cx="120" cy="88" r="36" fill={C.forest} {...line} strokeWidth={2.5} />
      <path d="M102 88l12 12 24-26" fill="none" stroke={C.paper} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
      <Heart x={186} y={88} s={0.7} />
      <Heart x={36} y={66} s={0.6} fill={C.saffron} />
    </Art>
  );
}

/** Rejected (gentle): a document with a few notes and a pencil, ready to be revised. */
export function RejectedArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 240 180" className={className} alt="A paper form with a couple of highlighted lines and a pencil resting on it, ready for a few changes.">
      <circle cx="120" cy="92" r="76" fill={C.cream2} />
      <path d="M70 26h80l26 26v104a6 6 0 0 1-6 6H70a6 6 0 0 1-6-6V32a6 6 0 0 1 6-6Z" fill={C.paper} {...line} />
      <path d="M150 26v26h26" fill={C.cream3} {...line} />
      <path d="M82 66h56M82 84h70M82 102h44M82 120h62" stroke={C.cream3} strokeWidth={6} strokeLinecap="round" />
      <path d="M78 96h52" stroke={C.saffronLight} strokeWidth={14} strokeLinecap="round" opacity={0.7} />
      <path d="M82 102h44" stroke={C.cream3} strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(160 120) rotate(-40)">
        <rect x="-8" y="-50" width="16" height="72" rx="3" fill={C.saffron} {...line} />
        <path d="M-8 22 0 38 8 22Z" fill={C.card} {...line} />
        <rect x="-8" y="-58" width="16" height="10" rx="3" fill={C.clayLight} {...line} strokeWidth={2.5} />
      </g>
      <Shirt x={44} y={146} s={0.55} fill={C.sage} />
    </Art>
  );
}

/** Trust section: a shield with a magnifying glass over a certificate. */
export function TrustArt({ className }: { className?: string }) {
  return (
    <Art viewBox="0 0 320 240" className={className} alt="A green shield with a heart in front of a certificate, with a magnifying glass checking the details.">
      <circle cx="160" cy="120" r="104" fill={C.mint} />
      <rect x="70" y="52" width="120" height="150" rx="10" fill={C.paper} {...line} transform="rotate(-6 130 127)" />
      <path d="M92 86h70M92 104h56M92 122h64" stroke={C.cream3} strokeWidth={6} strokeLinecap="round" transform="rotate(-6 130 127)" />
      <circle cx="118" cy="166" r="14" fill={C.saffron} {...line} transform="rotate(-6 130 127)" />
      <path d="M200 64c22 10 40 12 56 10 0 60-16 96-56 116-40-20-56-56-56-116 16 2 34 0 56-10Z" fill={C.forest2} {...line} />
      <Heart x={188} y={110} s={1} fill={C.paper} />
      <circle cx="102" cy="150" r="26" fill={C.paper} fillOpacity={0.6} {...line} />
      <path d="M84 170 62 194" stroke={C.ink} strokeWidth={10} strokeLinecap="round" />
      <path d="M84 170 62 194" stroke={C.clay} strokeWidth={5} strokeLinecap="round" />
      <Sparkle x={262} y={46} s={0.8} />
    </Art>
  );
}
