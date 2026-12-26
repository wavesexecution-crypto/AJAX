import { useEffect, type ReactNode } from "react"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import type { Point } from "@/data/case-studies"
import { useContactPopup } from "@/lib/contact-popup"
import { cn } from "@/lib/utils"

const HOME_TITLE = "Seai. - Automation service business"
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"

export function Chapter({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="mt-28 lg:mt-40">
      <h2 className="max-w-3xl text-balance text-[clamp(32px,4.6vw,56px)] font-serif font-light leading-[1.12] tracking-tight">{title}</h2>
      <p className="mt-6 max-w-2xl text-[18px] leading-relaxed text-white/70">{text}</p>
      {children}
    </section>
  )
}

export function Points({ points, className }: { points: Point[]; className?: string }) {
  return (
    <dl className={cn("mt-12 grid gap-8 md:gap-x-12 md:gap-y-10", className)}>
      {points.map((point) => (
        <div key={point.title}>
          <dt className="text-[17px]">{point.title}</dt>
          <dd className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/65">{point.text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Connected stages, read left to right (top to bottom on phones). */
export function Flow({ stages, className }: { stages: Point[]; className?: string }) {
  return (
    <ol className={cn("mt-12 grid gap-px overflow-hidden rounded-[24px] bg-white/20", className)}>
      {stages.map((stage) => (
        <li key={stage.title} className="bg-[#0c0c0c] p-6">
          <h3 className="text-[17px]">{stage.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-white/65">{stage.text}</p>
        </li>
      ))}
    </ol>
  )
}

interface CaseStudyPageProps {
  title: string
  problem: string
  scope: string
  /** Id of the matching summary on the homepage. */
  backTo: string
  closing: string
  onSection: (id: string) => void
  children: ReactNode
}

/** Frame shared by the full case study pages: nav, title, content, contact, footer. */
export function CaseStudyPage({ title, problem, scope, backTo, closing, onSection, children }: CaseStudyPageProps) {
  const openContact = useContactPopup()

  useEffect(() => {
    document.title = `${title} for AMPL Capital | Seai.`
    return () => {
      document.title = HOME_TITLE
    }
  }, [title])

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      <SiteBackground />
      <SiteNav onSection={onSection} />

      <main className="relative z-10 px-6 pb-32 pt-28">
        <article className="mx-auto max-w-7xl">
          <a href={`#${backTo}`} className={cn("inline-flex min-h-11 items-center text-[15px] text-white/70 underline decoration-white/30 underline-offset-4 transition-colors hover:text-white", focusRing)}>
            Back to case studies
          </a>
          <h1 className="mt-8 max-w-5xl text-balance text-[clamp(44px,8vw,108px)] font-serif font-light leading-[1.02] tracking-tight">
            {title}
          </h1>
          <p className="mt-8 max-w-2xl text-[20px] leading-relaxed text-white/75">{problem}</p>
          <p className="mt-4 text-[15px] text-white/65">{scope}</p>

          {children}

          <div className="mt-28 flex flex-wrap items-center gap-x-8 gap-y-5">
            <p className="text-[24px] font-serif font-light">{closing}</p>
            <button
              type="button"
              onClick={openContact}
              className={cn("h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85", focusRing)}
            >
              Talk to us
            </button>
          </div>
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}
