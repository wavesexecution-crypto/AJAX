import { useEffect, useRef, useState } from "react"
import { Menu, X } from "lucide-react"
import { LiquidButton } from "@/components/ui/liquid-glass-button"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import Velaris from "@/components/ui/velaris"
import { WordmarkFooter } from "@/components/ui/wordmark-footer"
import { useContactPopup } from "@/lib/contact-popup"
import { cn } from "@/lib/utils"

const MONO_COLORS = ["#1a1a1a", "#4d4d4d", "#8f8f8f", "#c9c9c9"]
const YEAR = new Date().getFullYear()

const navButton =
  "bg-transparent text-white hover:bg-white/10 hover:scale-100 rounded-full overflow-hidden focus-visible:ring-0 focus-visible:border-0 focus-visible:outline-none [&>div:first-child]:shadow-none"

/** Live monochrome background, fixed across the whole site. */
export function SiteBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0">
      <Velaris
        className="h-full"
        height="100%"
        bg="#050505"
        colors={MONO_COLORS}
        speed={1.2}
        grain={0.25}
      />
      <div className="absolute inset-0 bg-black/45" />
    </div>
  )
}

const NAV_ITEMS = [
  { id: "products", label: "Products" },
  { id: "services", label: "Services" },
  { id: "case-study", label: "Case Study" },
]

/** Live metal border on our own pages; a plain teal outline over a case study. */
function NavButton({ light, onClick, children }: { light: boolean; onClick: () => void; children: string }) {
  if (light) {
    return (
      <button type="button" onClick={onClick} className="h-9 cursor-pointer whitespace-nowrap rounded-full border border-ampl-teal/40 bg-white px-4 text-[14px] font-medium text-ampl-deep transition-colors hover:bg-ampl-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ampl-deep">
        {children}
      </button>
    )
  }
  return (
    <LiquidMetalBorder className="rounded-full" thickness={2}>
      <LiquidButton variant="default" size="sm" className={`${navButton} whitespace-nowrap`} onClick={onClick}>
        {children}
      </LiquidButton>
    </LiquidMetalBorder>
  )
}

interface SiteNavProps {
  /** Navigate to a home-page section (scrolls there, leaving any detail page). */
  onSection: (id: string) => void
}

/** Fixed navbar shared by the home page and the product detail pages. */
export function SiteNav({ onSection }: SiteNavProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [light, setLight] = useState(false)
  const openContact = useContactPopup()
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  // The case studies use the client's light palette, so the navbar turns light while over one.
  useEffect(() => {
    const surface = document.querySelector("[data-light-surface]")
    if (!surface) return
    const observer = new IntersectionObserver(([entry]) => setLight(entry.isIntersecting), { rootMargin: "0px 0px -95% 0px" })
    observer.observe(surface)
    return () => observer.disconnect()
  }, [])

  // Close the phone menu on Escape or a tap outside the navbar.
  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setMenuOpen(false)
      toggleRef.current?.focus()
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("pointerdown", onPointerDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("pointerdown", onPointerDown)
    }
  }, [menuOpen])

  const goTo = (id: string) => {
    setMenuOpen(false)
    onSection(id)
  }

  return (
    <nav ref={navRef} className={cn("fixed top-0 left-0 right-0 z-50 flex h-16 items-center justify-between px-6 backdrop-blur-xl", light && "border-b border-ampl-line bg-white/90")}>
      <a
        href="#hero"
        className={cn("flex items-center gap-2 font-serif text-[32px] font-light tracking-tight", light ? "text-ampl-deep" : "text-white")}
        onClick={(e) => { e.preventDefault(); goTo("hero") }}
      >
        Seai.
      </a>
      <div className="hidden md:flex items-center gap-4">
        {NAV_ITEMS.map(({ id, label }) => (
          <NavButton key={id} light={light} onClick={() => goTo(id)}>{label}</NavButton>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <NavButton light={light} onClick={() => { setMenuOpen(false); openContact() }}>Call Us Right Now</NavButton>
        <button
          ref={toggleRef}
          type="button"
          className={cn("-mr-2 grid size-11 place-items-center rounded-full transition-colors focus-visible:outline-2 md:hidden", light ? "text-ampl-deep hover:bg-ampl-soft focus-visible:outline-ampl-deep" : "text-white hover:bg-white/10 focus-visible:outline-white/60")}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>
      <div
        id="mobile-menu"
        hidden={!menuOpen}
        className={cn("absolute inset-x-0 top-full border-y px-6 py-2 md:hidden", light ? "border-ampl-line bg-white" : "border-white/10 bg-[#050505]")}
      >
        {NAV_ITEMS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={cn("block w-full border-b py-4 text-left font-serif text-[22px] font-light transition-colors last:border-b-0 focus-visible:outline-2", light ? "border-ampl-line text-ampl-deep focus-visible:outline-ampl-deep" : "border-white/10 text-white/80 hover:text-white focus-visible:outline-white/60")}
            onClick={() => goTo(id)}
          >
            {label}
          </button>
        ))}
      </div>
    </nav>
  )
}

/** Wordmark footer shared by the home page and the product detail pages. */
export function SiteFooter() {
  const openContact = useContactPopup()

  return (
    <WordmarkFooter
      className="relative z-10"
      name="Seai."
      legalName="Seai Automation"
      year={YEAR}
      description="Intelligent automation systems that qualify leads, remove repetitive work, and give your team its time back."
      columns={[
        {
          title: "Navigate",
          links: [
            { label: "Home", href: "#hero" },
            { label: "Products", href: "#products" },
            { label: "Services", href: "#services" },
          ],
        },
        {
          title: "Get in touch",
          links: [
            { label: "Book a free audit", onClick: openContact },
            { label: "Talk to us", onClick: openContact },
          ],
        },
      ]}
    />
  )
}
