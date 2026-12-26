import { useEffect } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { useContactPopup } from "@/lib/contact-popup"
import { PRODUCTS, productPath, type Product } from "@/data/products"

const HOME_TITLE = "Seai. - Automation service business"

interface ProductDetailProps {
  product: Product
  /** Navigate to a home-page section (scrolls there, leaving this page). */
  onSection: (id: string) => void
}

function TextSection({ title, paragraphs }: { title: string; paragraphs: string[] }) {
  if (paragraphs.length === 0) return null
  return (
    <div>
      <h2 className="text-3xl font-serif font-light text-white mb-8">{title}</h2>
      <div className="max-w-3xl space-y-4">
        {paragraphs.map((paragraph) => (
          <p key={paragraph} className="text-white/60 leading-relaxed">
            {paragraph}
          </p>
        ))}
      </div>
    </div>
  )
}

function ListBox({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h2 className="text-3xl font-serif font-light text-white mb-8">{title}</h2>
      <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
        <div className="relative w-full rounded-[32px] overflow-hidden shadow-2xl bg-black/30 backdrop-blur-2xl">
          <div className="p-8 lg:p-12 flex flex-col gap-4">
            {items.map((item) => (
              <div key={item} className="flex items-start gap-4 text-white/80">
                <span className="mt-2 w-2 h-2 rounded-full bg-white/40 shrink-0" />
                <span className="text-[15px] leading-relaxed">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </LiquidMetalBorder>
    </div>
  )
}

/**
 * Dedicated detail page for one product, reached from its "Explore"
 * link in the Products section (`#/products/<slug>`).
 *
 * Styling deliberately reuses the home page's exact tokens: the fixed
 * monochrome background, navbar and footer, `text-3xl font-serif`
 * section headings, `text-white/60` body copy, and the rounded-[32px]
 * liquid-metal boxes (`bg-black/30 backdrop-blur-2xl`) used by the
 * Products list. Content comes from `src/data/products.ts`; sections
 * render only when content exists there.
 */
export default function ProductDetail({ product, onSection }: ProductDetailProps) {
  const openContact = useContactPopup()
  useEffect(() => {
    document.title = `${product.name} — Seai.`
    return () => {
      document.title = HOME_TITLE
    }
  }, [product.name])

  const otherProducts = PRODUCTS.filter((p) => p.slug !== product.slug)

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      <SiteBackground />
      <SiteNav onSection={onSection} />

      <main className="relative z-10">
        {/* Product header */}
        <section className="relative pt-24 px-6">
          <div className="mx-auto max-w-7xl">
            <a
              href="#products"
              className="text-[12px] font-mono text-white/40 hover:text-white transition-colors"
            >
              Back to Products
            </a>
            <p className="mt-8 text-xs font-mono uppercase tracking-widest text-white/50">
              Products
            </p>
            <h1 className="mt-4 text-[clamp(48px,12vw,120px)] font-serif font-light leading-none tracking-tight text-white">
              {product.name}
            </h1>
            <p className="mt-8 max-w-md text-[15px] leading-relaxed text-white/60">
              {product.tagline}
            </p>
          </div>
        </section>

        {/* Divider line */}
        <div className="relative mt-24">
          <div className="mx-auto max-w-[1400px] h-[1px] bg-white/20" />
        </div>

        <section className="relative pt-24 px-6">
          <div className="mx-auto max-w-7xl flex flex-col gap-24">
            <TextSection title="What it is" paragraphs={product.whatItIs} />
            <TextSection title="What it does" paragraphs={product.purpose} />
            <TextSection title="How it works" paragraphs={product.howItWorks} />
            <ListBox title="Key capabilities" items={product.benefits} />
            <ListBox title="Who it's for" items={product.whoFor} />
          </div>
        </section>

        {/* More products */}
        <section className="relative pt-24 px-6">
          <div className="mx-auto max-w-7xl">
            <h2 className="text-3xl font-serif font-light text-white mb-8">More Products</h2>
            <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
              <div className="relative w-full rounded-[32px] overflow-hidden shadow-2xl bg-black/30 backdrop-blur-2xl">
                <div className="p-8 lg:p-12 flex flex-col gap-4">
                  {otherProducts.map((other) => (
                    <a
                      key={other.slug}
                      href={productPath(other.slug)}
                      aria-label={`Explore ${other.name}`}
                      className="flex items-center justify-between gap-4 text-white/80 hover:text-white transition-colors duration-300"
                    >
                      <div className="flex items-center gap-4">
                        <span className="w-2 h-2 rounded-full bg-white/40 shrink-0" />
                        <span className="font-serif text-[20px] leading-tight lg:text-[24px]">{other.name}</span>
                      </div>
                      <span className="text-[12px] font-mono text-white/40 hover:text-white transition-colors">
                        Explore
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            </LiquidMetalBorder>
          </div>
        </section>

        {/* CTA */}
        <section className="relative pt-24 px-6 pb-32">
          <div className="mx-auto max-w-7xl">
            <h2 className="text-3xl font-serif font-light text-white mb-8">Talk to us</h2>
            <p className="max-w-md text-[15px] leading-relaxed text-white/60 mb-10">
              Want to talk about {product.name}, or about SEAI automation for your team?
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <LiquidMetalButton label="Talk to us" onClick={openContact} />
              <a
                href="#products"
                className="text-[12px] font-mono text-white/40 hover:text-white transition-colors"
              >
                Back to Products
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
