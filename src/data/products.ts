/**
 * Product content for the SEAI site.
 *
 * This module is the single source of truth for:
 *   - the product names listed in the Products section on the home page
 *   - the dedicated detail page (route `#/products/<slug>`) behind each
 *     product's "Explore" link
 *
 * Copy rule: only wording already present on the site is used here —
 * the product names themselves, and SEAI's own description of its
 * automation systems ("intelligent automation systems that qualify
 * leads 24/7, eliminate repetitive work, and give your team back the
 * hours that actually move the business forward"). No features,
 * pricing, integrations, or guarantees are claimed beyond that.
 *
 * To add more detail later, extend the relevant product entry below:
 * every detail-page section renders only when its content is present,
 * so new paragraphs or list items can be added without layout changes.
 */

export interface Product {
  /** URL slug used in the route `#/products/<slug>`. */
  slug: string
  /** Product name as listed on the site. */
  name: string
  /** Short intro line shown at the top of the detail page. */
  tagline: string
  /** "What it is" section paragraphs. */
  whatItIs: string[]
  /** "What it does" / purpose section paragraphs. */
  purpose: string[]
  /** "How it works" section paragraphs. */
  howItWorks: string[]
  /** Key capabilities / benefits, shown as a dotted list. */
  benefits: string[]
  /** Who it is for / use cases, shown as a dotted list. */
  whoFor: string[]
}

/**
 * What every SEAI automation system is built to do, in the site's own
 * wording. Kept shared across products because the site states these
 * outcomes for SEAI's systems as a whole, not per product.
 */
const SHARED_BENEFITS: string[] = [
  "Qualify leads — SEAI builds intelligent automation systems that qualify leads 24/7.",
  "Eliminate repetitive work — automation that removes the repetitive work from your team's day.",
  "Give your team its time back — the hours that actually move the business forward.",
]

const SHARED_WHO_FOR: string[] = [
  "Teams that receive leads to qualify.",
  "Teams spending time on repetitive work that automation can take over.",
]

export const PRODUCTS: Product[] = [
  {
    slug: "seai-whatsapp",
    name: "Seai WhatsApp",
    tagline: "The WhatsApp product in SEAI's range of automation systems.",
    whatItIs: [
      "Seai WhatsApp is one of the products in SEAI's product range. SEAI is an automation service business — an autonomous business operations automation company.",
      "As its name indicates, Seai WhatsApp is the SEAI product built around WhatsApp.",
    ],
    purpose: [
      "SEAI builds intelligent automation systems that qualify leads 24/7, eliminate repetitive work, and give your team back the hours that actually move the business forward. Seai WhatsApp sits in that product range, as the WhatsApp entry.",
    ],
    howItWorks: [
      "Seai WhatsApp is presented alongside SEAI's other automation systems: systems built to qualify leads and remove repetitive work, so your team gets its time back.",
    ],
    benefits: SHARED_BENEFITS,
    whoFor: [
      "Teams that work with leads on WhatsApp.",
      ...SHARED_WHO_FOR,
    ],
  },
  {
    slug: "seai-voice",
    name: "Seai Voice",
    tagline: "The voice product in SEAI's range of automation systems.",
    whatItIs: [
      "Seai Voice is one of the products in SEAI's product range. SEAI is an automation service business — an autonomous business operations automation company.",
      "As its name indicates, Seai Voice is the SEAI product built around voice.",
    ],
    purpose: [
      "SEAI builds intelligent automation systems that qualify leads 24/7, eliminate repetitive work, and give your team back the hours that actually move the business forward. Seai Voice sits in that product range, as the voice entry.",
    ],
    howItWorks: [
      "Seai Voice is presented alongside SEAI's other automation systems: systems built to qualify leads and remove repetitive work, so your team gets its time back.",
    ],
    benefits: SHARED_BENEFITS,
    whoFor: [
      "Teams whose leads and enquiries come in by voice.",
      ...SHARED_WHO_FOR,
    ],
  },
  {
    slug: "seai-custom",
    name: "Seai Custom",
    tagline: "The custom entry in SEAI's range of automation systems.",
    whatItIs: [
      "Seai Custom is one of the products in SEAI's product range. SEAI is an automation service business — an autonomous business operations automation company.",
      "As its name indicates, Seai Custom is the custom entry in that range: an automation system built as a custom engagement rather than a standard product.",
    ],
    purpose: [
      "SEAI builds intelligent automation systems that qualify leads 24/7, eliminate repetitive work, and give your team back the hours that actually move the business forward. Seai Custom is the custom way into that same range.",
    ],
    howItWorks: [
      "Seai Custom is presented alongside SEAI's other automation systems: systems built to qualify leads and remove repetitive work, so your team gets its time back.",
    ],
    benefits: SHARED_BENEFITS,
    whoFor: [
      "Teams that need an automation system built around their own way of working.",
      ...SHARED_WHO_FOR,
    ],
  },
]

/** Deep link to a product's detail page (hash route, matching the site's existing hash navigation). */
export function productPath(slug: string): string {
  return `#/products/${slug}`
}

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find((product) => product.slug === slug)
}
