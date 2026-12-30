/**
 * The two public addresses. seai.world is the company site and seai.store is
 * where the products live. Both come from this one project, so in a preview
 * they are two pages of the same address.
 */
const { hostname, pathname } = window.location
const live = /(^|\.)seai\.(world|store)$/.test(hostname)

export const MAIN_URL = live ? "https://seai.world/" : "/"
export const STORE_URL = live ? "https://seai.store/" : "/store.html"

const onStore = /(^|\.)seai\.store$/.test(hostname) || pathname === "/store.html"

/** Guides are pages of their own on the company site. */
const onGuide = pathname.startsWith("/guides/")

/** Where a section lives: a plain hash on this site, or the other site's address. */
export function sectionHref(id: string): string {
  if (id === "products") return onStore ? "#products" : STORE_URL
  return onStore || onGuide ? (id === "hero" ? MAIN_URL : `${MAIN_URL}#${id}`) : `#${id}`
}
