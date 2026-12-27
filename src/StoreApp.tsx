import { useEffect, useState } from "react"
import { ProductsSection } from "@/components/products-section"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button"
import { getProduct } from "@/data/products"
import { useContactPopup } from "@/lib/contact-popup"
import { MAIN_URL, sectionHref } from "@/lib/sites"
import ProductDetail from "@/pages/ProductDetail"

const productIn = (hash: string) => getProduct(hash.match(/^#\/products\/([a-z0-9-]+)\/?$/)?.[1] ?? "")

/** seai.store: the products, with a page for each at `#/products/<slug>`. */
export default function StoreApp() {
  const openContact = useContactPopup()
  const [hash, setHash] = useState(() => window.location.hash)
  const product = productIn(hash)

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [])

  useEffect(() => {
    if (product) window.scrollTo(0, 0)
    else if (hash === "#products") document.getElementById("products")?.scrollIntoView({ behavior: "smooth" })
    // Links shared while the whole site lived here still find their page.
    else if (hash.length > 1 && !hash.startsWith("#/products")) window.location.replace(MAIN_URL + hash)
  }, [hash, product])

  const goSection = (id: string) => {
    if (id === "products" && !product) document.getElementById(id)?.scrollIntoView({ behavior: "smooth" })
    else window.location.assign(sectionHref(id))
  }

  if (product) return <ProductDetail product={product} onSection={goSection} />

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      <SiteBackground />
      <SiteNav onSection={goSection} />

      <main className="relative z-10">
        <section className="flex min-h-svh flex-col px-6 pb-28 pt-24">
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
              <LiquidMetalButton label="Get Started" onClick={openContact} />
            </div>
          </div>
        </section>
        <ProductsSection />
      </main>

      <SiteFooter />
    </div>
  )
}
