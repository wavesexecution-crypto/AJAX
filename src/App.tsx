import { useEffect, useState } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button"
import { CaseStudySection } from "@/components/case-study-section"
import { ProcessSection } from "@/components/process-section"
import { ServicesSection } from "@/components/services-section"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { COMPLIANCE_PATH, REGISTER_PATH } from "@/data/case-studies"
import { getProduct, type Product } from "@/data/products"
import { useContactPopup } from "@/lib/contact-popup"
import ComplianceCaseStudy from "@/pages/ComplianceCaseStudy"
import ProductDetail from "@/pages/ProductDetail"
import ShareRegisterCaseStudy from "@/pages/ShareRegisterCaseStudy"

/**
 * Routing: the site is a single-page app with hash navigation
 * (`#hero`, `#products`, …). Detail pages use hash routes
 * (`#/products/<slug>`, `#/case-studies/<slug>`) so deep links work on any static
 * host with no server rewrites. Any other hash renders the home page
 * and scrolls to the matching section.
 */
type Route = { type: "home" } | { type: "product"; product: Product } | { type: "share-register" } | { type: "compliance" }

function parseRoute(hash: string): Route {
  const match = hash.match(/^#\/products\/([a-z0-9-]+)\/?$/)
  if (match) {
    const product = getProduct(match[1])
    if (product) return { type: "product", product }
  }
  const path = hash.replace(/\/$/, "")
  if (path === REGISTER_PATH) return { type: "share-register" }
  if (path === COMPLIANCE_PATH) return { type: "compliance" }
  return { type: "home" }
}

export default function App() {
  const openContact = useContactPopup()
  const [hash, setHash] = useState(() => window.location.hash)
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))

  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash)
      setRoute(parseRoute(window.location.hash))
    }
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [])

  const scrollTo = (id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: "smooth" })
  }

  // Coming from a detail page: start at the top. Back on the home
  // page with a section hash (e.g. "#products"): scroll to it.
  useEffect(() => {
    if (route.type !== "home") {
      window.scrollTo(0, 0)
      return
    }
    const id = hash.startsWith("#/") ? "" : hash.slice(1)
    if (id) scrollTo(id)
  }, [route, hash])

  // Home-page section navigation: scroll in place on the home page,
  // or go back home first when coming from a detail page.
  const goSection = (id: string) => {
    if (route.type !== "home") {
      window.location.hash = id
    } else {
      scrollTo(id)
    }
  }

  if (route.type === "product") {
    return <ProductDetail product={route.product} onSection={goSection} />
  }

  if (route.type === "share-register") {
    return <ShareRegisterCaseStudy onSection={goSection} />
  }

  if (route.type === "compliance") {
    return <ComplianceCaseStudy onSection={goSection} />
  }

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      {/* Live monochrome background across the whole site */}
      <SiteBackground />

      {/* Navbar */}
      <SiteNav onSection={goSection} />

      <main className="relative z-10">
        {/* Hero */}
        <section id="hero" className="relative flex min-h-svh w-full items-center overflow-hidden pt-16">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/60 via-black/10 to-transparent" />
          <div className="pointer-events-none absolute -left-32 top-1/2 h-[560px] w-[560px] -translate-y-1/2 rounded-full bg-white/[0.06] blur-[120px]" />
          <div className="relative z-10 w-full px-6 py-16 lg:px-12 lg:py-24">
            {/* Wordmark + proposition */}
            <div>
              <h1 className="text-[clamp(64px,15vw,180px)] font-serif font-light leading-none tracking-tight text-white">
                Seai.
              </h1>
              <p className="mt-4 text-xs font-mono uppercase tracking-widest text-white/50">
                Automation Service Business
              </p>
              <p className="mt-8 max-w-md text-[15px] leading-relaxed text-white/60">
                We build intelligent automation systems that qualify leads 24/7,
                eliminate repetitive work, and give your team back the hours that
                actually move the business forward.
              </p>
              <div className="mt-10 flex items-center gap-3">
                <div className="flex -space-x-2">
                  {["AC", "NV", "OS", "LM"].map((initials) => (
                    <span
                      key={initials}
                      className="grid size-8 place-items-center rounded-full border border-white/15 bg-white/10 text-[9px] font-mono tracking-widest text-white/70 backdrop-blur-sm"
                    >
                      {initials}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] font-mono uppercase tracking-widest text-white/40">
                  Trusted by 50+ teams
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Divider line between hero and products */}
        <div className="relative -mt-[1px]">
          <div className="mx-auto max-w-[1400px] h-[1px] bg-white/20" />
        </div>

        {/* Products */}
        <section id="products" className="relative min-h-[60vh] pt-24 px-6">
          <div className="mx-auto max-w-7xl">
            <h2 className="text-3xl font-serif font-light text-white mb-8">Products</h2>
            {/* Call to action box */}
            <div className="relative">
              <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
                <div className="flex h-[420px] w-full flex-col items-center justify-center rounded-[32px] bg-black/30 px-8 text-center shadow-2xl backdrop-blur-2xl lg:h-[500px]">
                  <p className="max-w-4xl text-balance text-[clamp(36px,6vw,76px)] font-serif font-light leading-[1.1] tracking-tight text-white">
                    Your operations are our products.
                  </p>
                  <p className="mt-6 text-[18px] text-white/60 lg:text-[20px]">Get started now.</p>
                </div>
              </LiquidMetalBorder>
              {/* Liquid metal button sits on the box border */}
              <div className="absolute -bottom-[23px] left-1/2 z-20 -translate-x-1/2">
                <LiquidMetalButton label="Get Started" onClick={openContact} />
              </div>
            </div>
          </div>
        </section>
        <ServicesSection />
        <ProcessSection />
        <CaseStudySection />
      </main>

      <SiteFooter />
    </div>
  )
}
