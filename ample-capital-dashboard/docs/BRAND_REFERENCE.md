# AMPL Capital — Official Brand Reference (from amplcapital.com)

*Extracted from the live rendered site https://amplcapital.com/ on 11 Dec 2026 (SPA; colours sampled from computed styles in-browser plus the HTML shell's inline CSS). This supersedes all earlier branding derived from the unrelated amplecapital.in, which has been discarded.*

## 1. Sources

| Evidence | URL |
|---|---|
| Rendered homepage (logo, banner, buttons, headings) | https://amplcapital.com/#/home |
| Rendered inner pages (footer teal, headings) | https://amplcapital.com/#/about-us , `#/nbfc`, `#/asset-management`, `#/wealth-management`, `#/investmentbanking`, `#/contact-us` |
| HTML shell (favicon, inline CSS vars, fonts) | https://amplcapital.com/ |
| Logo assets | https://amplcapital.com/assets/img/logo/ampl-white-logo.webp · `…/ampl-gold-logo.webp` · https://amplcapital.com/assets/img/ampl-favicon-green.png |

## 2. Colour palette — exact values and roles

The site's own framework CSS variables (Bootstrap defaults such as `#007BFF`) are **not** brand colours and are excluded. AMPL brand colours as rendered:

| Hex | Where observed (computed style) | Role | Dashboard mapping |
|---|---|---|---|
| `#006969` (deep teal) | Footer background; H2/H3 heading colour (`rgb(0,105,105)`) | Primary dark / headings | `--navy`, `--plum-deep`; sidebar deep gradient; headings |
| `#028D82` (teal) | Primary button background (`rgb(2,141,130)`, white text) e.g. About "Read More" | Primary action | `--plum`, `--navy-2`; primary buttons, links, avatars, chart series 2 |
| `#F3CC00` (gold) | Hero slider button background (`rgb(243,204,0)`, black text) | Accent / emphasis CTA | `--peach`; nav active edge, KPI accent, liquid-frame mid-stop, focus |
| `#C8A96A` (muted gold) | Top announcement banner background (`rgb(200,169,106)`), black text — *"Credent Global Finance Limited is Now AMPL Capital Limited"* | Banner/accent surface | Chart series 4; banner tints |
| `#CA3C08` (rust) | Inline stylesheet link colour `a{color:#ca3c08}`; logo link computed `rgb(202,60,8)` | Link accent | Chart series 6; sparing emphasis only |
| `#555555` | Body text colour (`rgb(85,85,85)`) | Body text | `--muted` (exact), `--ink` derived darker teal-grey `#2B3533` |
| `#FFFFFF` | Body/page background; text on teal/gold-dark | Surface | `--card`, text on brand surfaces |

Also present: WhatsApp widget green `#25D366` (third-party widget, not treated as brand core).

**Type:** Montserrat (headings, weight 700 rendered) + system-ui body stack (site body computed font is the Bootstrap system stack). Dashboard adaptation (2026-12-11 redesign, per explicit user direction for a Zara × Palantir register): **Fraunces** (OFL editorial serif) for display headings/KPI numerals + **Inter** for UI/body/data — a deliberate design-language pairing, *not* claimed as the site's fonts. Site-authentic Montserrat/system pairing is recorded here for reference.

**Derived tints used by the dashboard** (shades of the tokens above, documented as derivations): slate `#5F716E`, slate-soft `#E9F1EE`, plum-soft `#E3F3F1`, chart tints `#3AA79C`, `#9DB8B4`, `#004B4B`, button gradient end `#0B7A71`, gold badge tint `#FEF3C7/#7A5C00`, shadow tint `rgba(0,79,79,…)`. Internal CSS variable names (`--plum`, `--navy`, `--peach`, badge classes `b-plum`…) were retained from v1 to avoid churn; their **values** are the AMPL tokens in the mapping column.

## 3. Logo assets (public, stored unmodified in `public/assets/`)

| Dashboard file | Official source | Size (px) | Aspect | Bytes | Use |
|---|---|---|---|---|---|
| `ampl-capital-logo-white.webp` | https://amplcapital.com/assets/img/logo/ampl-white-logo.webp | 1599 × 495 | 3.230 | 35,490 | **Sidebar brand block** (white wordmark on deep-teal sidebar; site uses it in header/footer) |
| `ampl-capital-logo-gold.webp` | https://amplcapital.com/assets/img/logo/ampl-gold-logo.webp | 1118 × 406 | 2.754 | 45,686 | Stored for dark/gold contexts; sidebar uses white for contrast consistency with the site header |
| `ampl-favicon-green.png` | https://amplcapital.com/assets/img/ampl-favicon-green.png | 640 × 653 | 0.979 | 17,592 | Browser favicon (browser scales it) |

## 4. Exact published addresses (verbatim)

- **Registered Office Address:** `12th FLOOR, UNIT NO. 1216, C WING, ONE BKC, G Block, Bandra Kurla Complex, Bandra East, Mumbai, Maharashtra 400051`
- **NBFC Office Address:** identical string (footer).
- **Asset Management Office Address:** `306, B2, Shubham Centre, Cardinal Gracious Road, Chakala Andheri East Mumbai - 400099`
- **London (Contact page):** `The Mille, 3rd Floor River Suite, 1000 Great West Road, Brentford, London, United Kingdom, TW8 9DW`
- Contact-page short form also published: `One BKC, C Wing, 1216, BKC, Mumbai, Maharashtra - 400051`.

Dashboard placement (2026-12-11 redesign): addresses live in **Settings → Company details** (Mumbai Registered + Asset Management offices verbatim, plus published phones/email) — not in the sidebar footer, which carries only a minimal status line. The London address above is published on AMPL's contact page and recorded here as sourced evidence, but is **not shown in the dashboard UI** per explicit user instruction to show only verified Mumbai office addresses in-product. A template-leftover Denver USA address in the site's JSON-LD is **not** an AMPL address and was ignored.

## 5. Before/after (correction)

The previous build used amplecapital.in's plum/navy/peach palette, its Udaipur logo/address, and its six services. All of that is discarded. Current dashboard: AMPL teal/gold palette above, official AMPL white wordmark + green favicon, AMPL's five published divisions as the service taxonomy, Mumbai/London addresses verbatim. SEAI-derived motion/border patterns are retained and recoloured with these tokens (liquid-frame gradient: teal → gold → deep teal).
