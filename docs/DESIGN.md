# Design system: Donate & Reuse

The goal is a warm, hopeful and trustworthy look, closer to a community noticeboard than a SaaS
dashboard. Pages should be readable for every age group, comfortable on a ₹8,000 phone, and calm
rather than busy.

Tokens live in [`frontend/src/index.css`](../frontend/src/index.css) (Tailwind v4 `@theme`). Components
live in [`frontend/src/components/ui`](../frontend/src/components/ui); import them from
`components/ui`.

---

## Current look: "Ocean blue", minimal (5 December 2026)

This section is the source of truth while the frontend keeps changing; where the older
sections below disagree (cream/forest/terracotta names, sidebar, boxed cards), this wins.

**Colour tokens** (`frontend/src/index.css`), renamed to say what they are:

| Token | Was | Value | Use |
| --- | --- | --- | --- |
| `mist-50…400` | cream | `#ffffff` → `#b3c3de` | Page (white), filled inputs (`mist-100`), hover fills, hairlines |
| `ink-900/700/500` | ink | `#0b1b3a` / `#2a3a57` / `#4a5874` | Navy text |
| `brand-50…900` | forest | `#eef4ff` → `#172f7a`, primary `brand-700` `#1d4ed8` | Buttons, active nav, links, focus ring |
| `aqua-50…700` | terracotta | `#ecfeff` → `#155e75` | Accent: eyebrows, accent buttons, callout lines |
| `saffron`, `danger` | unchanged | | Warnings, errors |

Plus `.ocean` (blue → indigo band), `.text-gradient` (one highlighted phrase), `.paper` (soft
blue/indigo/cyan washes) and `--shadow-glow` (blue glow under primary actions). Every text pair
was re-measured for WCAG AA: ink-900 on mist-100 15.88, ink-500 on mist-100 6.66, white on
brand-700 6.70, brand-700 on mist-100 6.25, aqua-700 on mist-100 6.77, white on aqua-600 5.36.

**Minimal surfaces, no boxes:** the page is white; `Card` has no background, border or shadow
(clickable cards get a white lift on hover); `forest`/`accent` callouts and `Alert`s are a 4px
coloured line on the left with a tint fading to the right; inputs are filled (`mist-100`, no
border until focus); empty states have no frame. Scrollbars are hidden site-wide (pages still
scroll with wheel, touch and keys) and sideways overflow is clipped.

**Navigation:** no sidebar. Signed-in pages have one top bar: logo, the main links in a pill
group (desktop, ≥1024px) with a blue pill that glides to the active link (GSAP), then the bell
and user menu. Phones and tablets keep the four-item bottom tab bar.

**Illustrations:** same drawings, recoloured from one palette (`illustrations/palette.tsx`):
navy outlines, blues, rose hearts, amber sun. Logo, favicon and `theme-color` are `#1d4ed8`.

**Motion** (all GSAP; `frontend/src/lib/motion.tsx`, core + ScrollTrigger + SplitText +
`@gsap/react`; everything off under `prefers-reduced-motion`, hover effects only for a mouse):

| Where | What |
| --- | --- |
| Landing hero | Headline words rise out of masks (SplitText), badge/buttons pop, gradient orbs drift and follow the pointer, the scene parallaxes on scroll |
| Hero scene (`useHeroScene`, landing and home banners) | Box drops in, van drives in, sun rays turn, hearts bob. Click: hearts burst from the door or box, the van drives off and round, the sun spins up. Hover: door swings open, box wiggles, van edges forward, sun glows |
| Donor / NGO home (`WelcomeBanner`) | Name types in letter by letter, the 👋 waves, plus the hero scene |
| Landing sections | Impact counters flip up and count; steps fold up with a connecting line drawn by scroll; trust points slide in; organization cards rise and tilt in 3D under the pointer; the closing band grows to full size as it scrolls in |
| Buttons on the landing page | Magnetic pull towards the pointer |
| Every signed-in page | Sections rise in one after another on navigation |
| Dialogs, drawer, popovers, toasts | Fade/slide in (drawer from the side or bottom) |
| Quantity drum | Compact 3-row drum, gradient middle band that springs on each change |

Rule learned the hard way: an element must not be driven by both an entrance tween and a hover
`quickTo` (the entrance gets cut short, e.g. buttons stuck at 70% size). Entrances animate a
wrapper; hover effects move the element inside it.

## Colour (Phase 2 to 5 December 2026; superseded by the section above)

| Token | Hex | Use |
| --- | --- | --- |
| `cream-50` | `#ffffff` | Cards, inputs, dialogs (surface) |
| `cream-100` | `#fdfbf7` | Page background |
| `cream-200` | `#f6f1e8` | Subtle fills, chips, table headers |
| `cream-300` | `#ebe3d4` | Borders and dividers |
| `ink-900` | `#1c2621` | Main text |
| `ink-700` | `#3a4740` | Secondary text |
| `ink-500` | `#57645d` | Hints, metadata |
| `forest-700` | `#175643` | **Primary**: buttons, active nav, links |
| `forest-50…900` | | Tints and shades for success states, focus ring (`forest-600`) |
| `terracotta-600` | `#b5532c` | **Accent**: eyebrows, accent buttons, badges |
| `saffron-400` | `#f1b443` | Highlights, the "pending" state |
| `danger-600` | `#b3261e` | Errors and destructive actions |

There are no purple gradients or neon glows. Depth comes from soft layered shadows and gentle CSS
radial "paper" washes (`.paper`), not stock imagery.

### Contrast (WCAG 2.1 AA, measured)

| Pair | Ratio |
| --- | --- |
| ink-900 on cream-100 | 15.07 |
| ink-700 on cream-100 | 9.43 |
| ink-500 on cream-100 / cream-50 | 6.00 / 6.20 |
| white on forest-700 (primary button) | 8.58 |
| forest-700 on cream-100 (links) | 8.30 |
| forest-800 on forest-50 (success badge) | 9.94 |
| terracotta-600 on cream-100 (eyebrow text) | 4.79 |
| white on terracotta-600 (accent button, CTA band) | 4.95 |
| saffron-700 on saffron-50 (warning badge) | 6.26 |
| danger-600 on cream-50 (field errors) | 6.54 |
| white on danger-600 (danger button) | 6.54 |
| forest-100 on forest-800 (impact strip) | 8.77 |

Every text pair is ≥ 4.5:1. Status is never shown by colour alone: badges always carry a label
("Pending review", "Verified", "Needs changes") and a dot.

---

## Typography

- **One family:** [Inter](https://fonts.google.com/specimen/Inter) (400–700) for headings, body
  and UI. Headings are semibold with slightly tight tracking (-0.02em). (Until December 2026
  headings used the Fraunces serif; the "warm, but modern" refresh dropped it, which also saves a
  37 KB font file.)
- Inter is **self-hosted** from `@fontsource-variable/inter` (weight axis only), imported in
  `frontend/src/main.tsx`, with `font-display: swap` and system-font fallbacks. No request goes
  to Google. `--font-display` still exists and points at Inter, so heading classes keep working.
- **Base size is 16px** (the browser default) with 1.6 line height. (It was 18px until the
  December 2026 refresh, which made every page look oversized on laptops.)

| Role | Class |
| --- | --- |
| Hero | `text-3xl sm:text-4xl lg:text-5xl font-display` |
| Page title | `.page-title` (`text-2xl sm:text-3xl`) |
| Section | `text-2xl font-display` |
| Card title | `text-xl font-display` |
| Body | `text-base` (16px), lead copy `text-lg` |
| Meta / hints | `text-sm text-ink-500` |

---

## Spacing, shape and depth

- **Spacing** follows Tailwind's 4px scale. Use 4–6 inside cards, 6–8 between sections and 16–20
  between landing bands.
- **Radius:** inputs and buttons `rounded-xl` (14px), cards `rounded-2xl` (20px), hero panels
  `rounded-3xl` and up.
- **Shadows:** `shadow-soft` (resting cards) and `shadow-lift` (hover, dialogs, popovers), both
  warm-tinted. Borders are subtle 1px `ring`s in `cream-300`.
- **Touch targets:** every interactive element is at least 44px (`min-h-11`), and buttons and inputs
  are 48px (`min-h-12`).

## Motion

All motion uses **GSAP** (`gsap` 3.15 with ScrollTrigger, plus the `useGSAP` hook from
`@gsap/react`), through one module, `frontend/src/lib/motion.tsx`:

| Where | What | Helper |
| --- | --- | --- |
| Landing hero | Text lines rise in one after another; the illustration settles, then floats gently | `useGSAP` timeline |
| Landing sections | Headings and cards fade up in staggered batches the first time they scroll into view | `useReveal` |
| Impact strip | Counters count up once when scrolled into view | `useCountUp` |
| Modals | Fade and rise on open | `useDialog` → `animateDialogOpen` |
| Drawer | Slides in from the right (tablet and up) or up from the bottom (phones) | same |
| Popovers, toasts, wake-up notice, login and register cards, onboarding steps | Short entrance (0.2–0.35 s) | `useEnter` / `<Enter>` |

- Defaults: `power3.out`, 0.45 s. Only `transform` and `opacity` animate; entrance styles are
  cleared afterwards so hover and focus styles are untouched.
- Every animation sits inside `gsap.matchMedia("(prefers-reduced-motion: no-preference)")`. With
  reduced motion nothing is hidden or moved, and counters show their final value at once.
- `useGSAP` reverts all tweens and ScrollTriggers when a component unmounts.
- Spinners, the skeleton shimmer and the hero's "live" dot stay as tiny CSS loops
  (`animate-spin`, `animate-shimmer`, `motion-safe:animate-ping`).
- GSAP is used under its "Standard 'no charge' license" (from its npm metadata). Only the core and
  ScrollTrigger are used, both in the public `gsap` package.

## Accessibility checklist

- A visible 3px `forest-600` focus ring (`:focus-visible`) and a "Skip to content" link on every
  layout.
- Modals and drawers use the native `<dialog>` (focus trap, Escape, inert background). Toasts sit in
  the top layer (Popover API), so they also show above open dialogs.
- Forms: labels are always visible, required fields are marked visually and for screen readers,
  errors are linked with `aria-describedby`, and focus moves to the first invalid field.
- Tabs follow the WAI-ARIA pattern (arrow keys, Home and End). Every illustration is
  `role="img"` with a written description.
- Tested at **360px**, **768px** and **1280px** widths, with no horizontal overflow on any page.

---

## Components (`frontend/src/components/ui`)

| Component | Notes |
| --- | --- |
| `Button`, `ButtonLink` | Variants: primary, secondary, accent, ghost, quiet, danger. Sizes: sm, md, lg. `loading` and `icon` props |
| `Input`, `PasswordInput` | Label, hint, error, leading/trailing slots; Show/Hide toggle for passwords |
| `Select` | Native select (best on mobile) with the same field chrome |
| `Textarea` | Optional live character counter |
| `Card`, `CardHeader` | Tones: default, muted, forest, accent. `interactive` lifts on hover |
| `Badge`, `StatusBadge` | Tones: neutral, success, warning, danger, info, accent. `StatusBadge` maps verification status |
| `Modal` | Native `<dialog>`; title, description and footer; can be made non-dismissible while busy |
| `Drawer` | Right panel on tablet and desktop, bottom sheet on phones |
| `Tabs` | Accessible tablist with count pills; pair with `tabPanelProps` |
| `Stepper` | Full stepper on tablet and up, "Step 2 of 4" with a progress bar on phones; completed steps are clickable |
| `ToastProvider` / `useToast` | `success`, `error`, `info`; live region; auto-dismiss |
| `Skeleton`, `SkeletonCard`, `PageSkeleton` | Shimmer placeholders, used instead of spinners |
| `EmptyState` | Illustration, title, description and one call to action |
| `ConfirmDialog` | Async `onConfirm` with a loading state; stays open on failure |
| `Pagination` | Windowed page numbers; "Page x of y" on phones |
| `ChoiceChips`, `TagInput` | Multi-select chips (real checkboxes underneath) and free-text tags |
| `Alert` | Inline error, info, success and warning boxes |
| `Timeline` | Vertical timeline (oldest first) with a coloured dot per entry, time, actor and an optional quoted reason. Renders an ordered list |

Donation-specific pieces live in `components/donations/shared.tsx`:

- **`DonationStatusBadge`:** one colour per status, used everywhere. Draft is neutral, Waiting for NGO is saffron, Accepted is green, Declined is red, No response is terracotta and Cancelled is neutral.
- **`RequestStatusBadge`:** the same colours for the NGO's view of a request.
- **`ItemList`:** quantity pill, category path, condition and notes.
- **`DonationTimeline`:** maps `status_history` onto `Timeline`, showing "You", the organization's name or "Automatic" as the actor.
- **`SchedulePanel`:** propose a pickup time (date + 2-hour window chips), accept or decline the other side's proposal, reschedule with a reason, and "Add to calendar" (.ics).
- **`ImpactCard` / `RatingCard`:** the donor's outcome after distribution, and a 1–5 star rating (real radio buttons).
- **`ReportProblem`:** "Report a problem" dialog (type + description).
- **`ReasonDialog`:** a modal with a reason or note field (required or optional) that stays open when the request fails.

The layout components live in `components/layout`:

- **`AppShell`:** sidebar at 1024px and up, top bar with the notification bell and user menu, and a
  bottom tab bar below 1024px. The tab bar holds four items; the sidebar's other links (marked
  `desktopOnly`) move into the user menu on phones.
- **`PublicLayout`:** sticky header and forest-green footer.
- **`Popover`**, **`NotificationBell`**, **`UserMenu`**.

## Charts (`frontend/src/components/charts.tsx`)

Hand-built, no library: `ColumnChart` (SVG time series), `HBarChart`, `Funnel`, and `ChartCard`, which wraps each chart in a `<figure>` with a caption and a "Show the data" table (the text alternative). Bars use forest-600, terracotta-500 or saffron-400 on cream-200 tracks. Every mark has a tooltip.

**Print:** `print:hidden` hides the app chrome, and `@page { size: A4 }` plus `break-inside-avoid` on cards gives a clean A4 report from the dashboard's "Print report" button.

## Illustrations

All artwork is **hand-made inline SVG** in `components/illustrations` and shares one style:

- flat shapes with a soft ink outline (`#1c2621`, 3px, round joins);
- cream, forest, terracotta and saffron fills;
- hearts, sparkles and leaves as recurring motifs;
- **no text and no faces**.

The palette and the shared `Art`, `Heart`, `Leaf`, `Shirt` and `Sparkle` helpers are in
`palette.tsx`.

| Illustration | Used on |
| --- | --- |
| `HeroIllustration` (16:9) | Landing hero, Open Graph image |
| `StepListItems`, `StepSchedulePickup`, `StepDelivered` | How it works, register role cards, login |
| `EmptyDonationsArt`, `EmptyAddressesArt`, `EmptyQueueArt`, `NoResultsArt` | Empty states |
| `PendingArt`, `VerifiedArt`, `RejectedArt` | NGO verification status |
| `TrustArt` | Landing trust section |

The Open Graph image is `frontend/public/assets/og-image.png` (1200×630, 55 KB; there is also a
22 KB `.webp`). It was rendered from the hero SVG, so it stays on-brand. The Higgsfield image tools
were requested for this artwork, but the account had no credits, so the inline-SVG fallback was
used. See the README's Phase 2 assumptions.
