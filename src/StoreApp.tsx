import { useEffect, useState } from "react"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { StudioDialog } from "@/components/studio-dialog"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button"
import { prepareIris } from "@/lib/iris-metal"
import { MAIN_URL, sectionHref } from "@/lib/sites"
import { useStudio } from "@/lib/studio"

/** seai.store: one promise, and the studio where Iris designs products for each visitor. */
export default function StoreApp() {
  const studio = useStudio()
  const [open, setOpen] = useState(false)

  // Get Iris ready while the visitor is still reading.
  useEffect(() => {
    const timer = window.setTimeout(prepareIris, 1200)
    return () => window.clearTimeout(timer)
  }, [])

  // Links shared while the whole site lived here still find their page.
  useEffect(() => {
    const follow = () => {
      const { hash } = window.location
      if (hash.length > 1 && !/^#\/?products/.test(hash)) window.location.replace(MAIN_URL + hash)
    }
    follow()
    window.addEventListener("hashchange", follow)
    return () => window.removeEventListener("hashchange", follow)
  }, [])

  const goSection = (id: string) => {
    if (id === "products") window.scrollTo({ top: 0, behavior: "smooth" })
    else window.location.assign(sectionHref(id))
  }

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      <SiteBackground />
      <SiteNav onSection={goSection} />

      <main className="relative z-10">
        <section id="products" className="flex min-h-svh flex-col px-6 pb-28 pt-24">
          <div className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col">
            <LiquidMetalBorder className="flex flex-1 rounded-[32px]" thickness={2}>
              <div className="flex w-full flex-col items-center justify-center rounded-[32px] bg-black/30 px-8 py-20 text-center shadow-2xl backdrop-blur-2xl">
                <h1 className="max-w-5xl text-balance text-[clamp(40px,7.4vw,112px)] font-serif font-light leading-[1.05] tracking-tight text-white">
                  Your operations are our products.
                </h1>
                <p className="mt-6 text-[18px] text-white/60 lg:text-[20px]">Get started now.</p>
              </div>
            </LiquidMetalBorder>
            {/* Liquid metal button sits on the box border */}
            <div className="absolute -bottom-[23px] left-1/2 z-20 -translate-x-1/2">
              <LiquidMetalButton label="Get Started" onClick={() => setOpen(true)} />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
      {open && <StudioDialog studio={studio} onClose={() => setOpen(false)} />}
    </div>
  )
}
