import { useEffect, useState } from "react"
import { CaseStudySection } from "@/components/case-study-section"
import { ProcessSection } from "@/components/process-section"
import { SeaiSymbol } from "@/components/seai-symbol"
import { ServicesSection } from "@/components/services-section"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { COMPLIANCE_PATH, REGISTER_PATH } from "@/data/case-studies"
import { sectionHref, STORE_URL } from "@/lib/sites"
import ComplianceCaseStudy from "@/pages/ComplianceCaseStudy"
import ShareRegisterCaseStudy from "@/pages/ShareRegisterCaseStudy"

/**
 * Routing: the site is a single-page app with hash navigation
 * (`#hero`, `#services`, …). Detail pages use hash routes
 * (`#/case-studies/<slug>`) so deep links work on any static
 * host with no server rewrites. Any other hash renders the home page
 * and scrolls to the matching section. Products live on seai.store
 * (StoreApp.tsx).
 */
type Route = { type: "home" } | { type: "share-register" } | { type: "compliance" }

function parseRoute(hash: string): Route {
  const path = hash.replace(/\/$/, "")
  if (path === REGISTER_PATH) return { type: "share-register" }
  if (path === COMPLIANCE_PATH) return { type: "compliance" }
  return { type: "home" }
}

export default function App() {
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

  // Product links from before they moved to seai.store.
  useEffect(() => {
    if (/^#\/?products/.test(hash)) window.location.replace(STORE_URL + (hash.startsWith("#/") ? hash : ""))
  }, [hash])

  // Coming from a detail page: start at the top. Back on the home
  // page with a section hash (e.g. "#services"): scroll to it.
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
    if (id === "products") {
      window.location.assign(sectionHref(id))
    } else if (route.type !== "home") {
      window.location.hash = id
    } else {
      scrollTo(id)
    }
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
              <h1 className="text-[clamp(64px,15vw,180px)] font-serif font-light leading-none tracking-tight whitespace-nowrap text-white">
                Se
                {/* Zero-size box on the baseline, so the symbol sits in the round part of the "a" at any size. */}
                <span className="relative inline-block">
                  <SeaiSymbol className="absolute bottom-[0.062em] left-[0.183em] h-[0.145em] w-[0.101em] opacity-10" />
                </span>
                ai.
              </h1>
              <p className="mt-4 text-xs font-mono uppercase tracking-widest text-white/50">
                Automation Service Business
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

        {/* Divider line between hero and services */}
        <div className="relative -mt-[1px]">
          <div className="mx-auto max-w-[1400px] h-[1px] bg-white/20" />
        </div>

        <ServicesSection />
        <ProcessSection />
        <CaseStudySection />
      </main>

      <SiteFooter />
    </div>
  )
}
