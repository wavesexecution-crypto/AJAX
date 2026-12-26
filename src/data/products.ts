/**
 * Product content for the SEAI site.
 *
 * This module is the single source of truth for:
 *   - the product names listed in the Products section on the home page
 *   - the dedicated detail page (route `#/products/<slug>`) behind each
 *     product's "Explore" link
 *
 * Copy rule: say only what the rest of the site says — the product
 * names, and the services in services.ts. No features, pricing,
 * integrations, or guarantees are claimed beyond that.
 *
 * To add more detail later, extend the relevant product entry below:
 * every detail-page section renders only when its content is present,
 * so new paragraphs or list items can be added without layout changes.
 */

import { SERVICES } from "@/data/services"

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

/** What goes into every system, shared because it is the same for each product. */
const SHARED_BENEFITS: string[] = SERVICES.map(({ name, description }) => `${name} — ${description}`)

const SHARED_WHO_FOR: string[] = [
  "Teams slowed down by the system they already have.",
  "Teams doing repetitive steps a system could handle.",
]

const PITCH = "Seai designs, redesigns and automates the systems a business runs on, so your team only does what needs a person."
const HOW_IT_STARTS = "It starts with a call. We audit your system, then give you a quotation based on what the audit shows."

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
      `${PITCH} Seai WhatsApp sits in that product range, as the WhatsApp entry.`,
    ],
    howItWorks: [
      HOW_IT_STARTS,
    ],
    benefits: SHARED_BENEFITS,
    whoFor: [
      "Teams that talk to their customers on WhatsApp.",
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
      `${PITCH} Seai Voice sits in that product range, as the voice entry.`,
    ],
    howItWorks: [
      HOW_IT_STARTS,
    ],
    benefits: SHARED_BENEFITS,
    whoFor: [
      "Teams whose enquiries come in by voice.",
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
      `${PITCH} Seai Custom is the custom way into that same range.`,
    ],
    howItWorks: [
      HOW_IT_STARTS,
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
