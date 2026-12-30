import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { PhoneMenu } from "@/components/phone-menu"
import { LiquidButton } from "@/components/ui/liquid-glass-button"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import Velaris from "@/components/ui/velaris"
import { WordmarkFooter } from "@/components/ui/wordmark-footer"
import { useContactPopup } from "@/lib/contact-popup"
import { sectionHref } from "@/lib/sites"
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
  /** Go to a section, on this site or the other one. */
  onSection: (id: string) => void
}

/** Fixed navbar shared by the home page and the product detail pages. */
export function SiteNav({ onSection }: SiteNavProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  // Stays on while the closing animation plays.
  const [menuShown, setMenuShown] = useState(false)
  const [overLight, setLight] = useState(false)
  const light = overLight && !menuShown
  const openContact = useContactPopup()
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const barRefs = useRef<(HTMLSpanElement | null)[]>([])

  // The case studies use the client's light palette, so the navbar turns light while over one.
  useEffect(() => {
    const surface = document.querySelector("[data-light-surface]")
    if (!surface) return
    const observer = new IntersectionObserver(([entry]) => setLight(entry.isIntersecting), { rootMargin: "0px 0px -95% 0px" })
    observer.observe(surface)
    return () => observer.disconnect()
  }, [])

  // Close the phone menu on Escape, when keyboard focus moves on to the page behind, or on a wider screen.
  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setMenuOpen(false)
      toggleRef.current?.focus()
    }
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Element
      if (!navRef.current?.contains(target) && !target.closest("#mobile-menu")) setMenuOpen(false)
    }
    const wide = window.matchMedia("(min-width: 768px)")
    const onWide = () => setMenuOpen(false)
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("focusin", onFocusIn)
    wide.addEventListener("change", onWide)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("focusin", onFocusIn)
      wide.removeEventListener("change", onWide)
    }
  }, [menuOpen])

  const toggleMenu = () => {
    setMenuShown(true)
    setMenuOpen((open) => !open)
  }

  const goTo = (id: string) => {
    setMenuOpen(false)
    onSection(id)
  }

  return (
    <>
    {/* The blur comes off while the menu shows, so its drops stay sharp behind the navbar. */}
    <nav ref={navRef} className={cn("fixed top-0 left-0 right-0 z-50 flex h-16 items-center justify-between px-6", !menuShown && "backdrop-blur-xl", light && "border-b border-ampl-line bg-white/90")}>
      <a
        href={sectionHref("hero")}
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
          onClick={toggleMenu}
        >
          {/* The menu animates its own copies of these bars, so they step aside while it shows. */}
          <span className={cn("col-start-1 row-start-1 flex flex-col gap-[5px]", menuShown && "invisible")}>
            {NAV_ITEMS.map(({ id }, index) => (
              <span key={id} ref={(el) => { barRefs.current[index] = el }} className="h-[2px] w-6 rounded-full bg-current" />
            ))}
          </span>
          <X aria-hidden="true" className={cn("col-start-1 row-start-1 size-7 transition-[opacity,rotate] duration-300", menuOpen ? "rotate-0 opacity-100 delay-[400ms]" : "-rotate-90 opacity-0")} />
        </button>
      </div>
    </nav>
    {menuShown && (
      <PhoneMenu
        items={NAV_ITEMS}
        open={menuOpen}
        bars={barRefs}
        onSelect={goTo}
        onDismiss={() => setMenuOpen(false)}
        onClosed={() => setMenuShown(false)}
      />
    )}
    </>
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
      description="Automation Service Business"
      columns={[
        {
          title: "Navigate",
          links: [
            { label: "Home", href: sectionHref("hero") },
            { label: "Products", href: sectionHref("products") },
            { label: "Services", href: sectionHref("services") },
            { label: "Guide: replacing Excel", href: "/guides/replace-excel-with-custom-dashboard/" },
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
