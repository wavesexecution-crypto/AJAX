# Design Reference — SEAI Public Site (visual language only)

*SEAI was used strictly as a visual/interaction reference. No SEAI branding, wording, business content, or identity was copied. No files under `D:\CIWBAIAU` were modified (the built site was served read-only for screenshots).*

## Exact source inspected

- **Site source:** `D:\CIWBAIAU\blue-landing\` — Vite + React + Tailwind, titled "Seai. - Automation service business" (`index.html`). Built output in `dist/` was rendered for reference captures (`docs/screenshots/seai-ref-desktop.png`, `seai-ref-mobile.png`).
- **Key files:** `src/index.css` (tokens), `src/App.tsx` (hero/sections), `src/components/site-layout.tsx` (nav/background/footer), `src/components/ui/liquid-metal-border.tsx`, `liquid-metal-button.tsx`, `liquid-glass-button.tsx`, `liquid-glass-card.tsx`, `velaris.tsx` (background shader), `wordmark-footer.tsx`.

## Reusable patterns found in SEAI (and how each was translated)

| SEAI pattern (implementation) | AMPL Capital translation | Where |
|---|---|---|
| **LiquidMetalBorder**: WebGL shader masked to a 1–2px border ring via `mask-composite: exclude`; content untouched; speed rises on hover/press | Pure-CSS animated gradient ring using the *same mask-to-ring technique* (`content-box` mask + xor/exclude), teal→gold→deep-teal AMPL gradient, slow 9s drift. No shader/GPU cost. `@supports`-gated so unsupported browsers keep the normal border | `.liquid-frame` — demo banner, Overview pipeline panel |
| **LiquidMetalButton**: layered `translateZ` depth, press = `translateY(1px) scale(.98)`, spring `cubic-bezier(.34,1.56,.64,1)`, click ripple radiating from pointer (600ms), hover speed-up | Buttons: press physics `translateY(1px) scale(.98)`, hover lift, primary sheen sweep on hover, JS pointer ripple (`.btn-ripple`, 600ms, removed after) | All `.btn` elements; `app.js: wireRipples()` |
| **LiquidGlass**: frost + refraction, sheen/bevel highlights, layered soft shadows, `hover:scale-105`, 250ms `cubic-bezier(0.1,0.4,0.2,1)` | Light-theme frosted topbar (`backdrop-blur + saturate`), card framing with layered shadows and teal-tinted hover border, KPI/service-card lifts on the same 250ms liquid easing (spring reserved for press/nav) | `.topbar`, `.card`, `.kpi`, `.card.lift` |
| **Velaris background**: fixed full-site animated noise shader (3 simplex layers + vignette + grain), dimmed by overlay | Static CSS brand glows (teal/deep-teal/gold radial tints at ~10% opacity) fixed behind the app — the *idea* of a living backdrop without motion behind data | `body::before` |
| **`animate-pulse` live dot + mono micro-labels** ("LINE OPEN"), tabular figures | Pulsing teal dot in the demo banner; `font-variant-numeric: tabular-nums` on KPI/pipeline numbers | `.live-dot`, `.kpi .k-value`, `.rail-step .r-num` |
| **Pill nav** with liquid borders, `hover:bg-white/10`, smooth section scrolling | Sidebar links: brighten + 2px slide on hover, gradient active pill with spring `nav-in` on route change; view-enter stagger only on navigation (never on filters/saves) | `.nav a`, `.view-enter` (`app.js: renderCurrent(…, animate)`) |
| **Hairline dividers** (`bg-white/20` 1px), generous section rhythm (`pt-24`, `max-w-7xl`) | Kept AMPL's spacing scale; hairlines remain `--line`; progress fills gained a slow liquid sheen (the shader's "flow", at UI scale) | `.progress>i::after` |
| **Responsive**: nav links hidden <md, clamp() type scaling | Existing AMPL breakpoints retained (sidebar→drawer under 900px); motion rules sit inside the same media structure | `styles.css` responsive block |

## Deliberately not carried over
- **Dark monochrome theme & SEAI identity** (near-black `#050505`, giant light-serif "Seai." wordmark, wordmark footer, marketing copy): AMPL keeps its verified light theme, teal/gold palette, Montserrat/system type, and business content. Giant-wordmark/footer devices are marketing gestures unsuited to an operations UI.
- **WebGL shaders** (`@paper-design/shaders`, glasskit refraction, Velaris): replaced with equivalent CSS techniques — zero added dependencies, predictable performance, no GPU/battery cost on staff machines.
- **Speed-reactive border animation** (hover/press shader speed changes): translated to static slow drift + hover sheens so motion never competes with reading data.

## Accessibility & performance guardrails
- All new animation is disabled under `prefers-reduced-motion: reduce` (global kill-switch retained and extended: ripples hidden, hover transforms removed); the ripple JS additionally checks `matchMedia` before creating elements.
- Focus visibility strengthened, not weakened: inputs/selects/search gain a teal focus ring on top of the existing peach `:focus-visible` outline.
- Enter animation is navigation-only — typing in filters and saving records never replay it, and hover lifts are ≤3px with shadow-only emphasis so tables stay stable under the pointer.
- No layout-thrashing animations: transforms/opacity/background-position only; the one continuous loop (9s border drift, 2.8s sheen) is gradient-position only.

## Verification
Reference captures: `seai-ref-desktop.png`, `seai-ref-mobile.png`. AMPL captures after adaptation: `ample-overview-liquid.png`, `ample-services-liquid.png`, `ample-mobile-liquid.png`. Test suite unchanged in scope (22 tests) and passing; `node --check` clean on modified JS.
