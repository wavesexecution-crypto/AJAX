import { useEffect, type ReactNode } from "react"
import { SiteFooter, SiteNav } from "@/components/site-layout"
import { ClientLogo } from "@/components/case-study-parts"
import type { Point } from "@/data/case-studies"
import { useContactPopup } from "@/lib/contact-popup"
import { cn } from "@/lib/utils"

const HOME_TITLE = "Seai. - Automation service business"
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ampl-deep"

export function Chapter({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="mt-28 lg:mt-40">
      <h2 className="max-w-3xl text-balance text-[clamp(30px,4.2vw,52px)] font-medium tracking-tight text-ampl-deep leading-[1.12] tracking-tight">{title}</h2>
      <p className="mt-6 max-w-2xl text-[18px] leading-relaxed text-ampl-muted">{text}</p>
      {children}
    </section>
  )
}

export function Points({ points, className }: { points: Point[]; className?: string }) {
  return (
    <dl className={cn("mt-12 grid gap-8 md:gap-x-12 md:gap-y-10", className)}>
      {points.map((point) => (
        <div key={point.title}>
          <dt className="text-[17px] font-medium text-ampl-deep">{point.title}</dt>
          <dd className="mt-2 max-w-xl text-[15px] leading-relaxed text-ampl-muted">{point.text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Connected stages, read left to right (top to bottom on phones). */
export function Flow({ stages, className }: { stages: Point[]; className?: string }) {
  return (
    <ol className={cn("mt-12 grid gap-px overflow-hidden rounded-[12px] border border-ampl-line bg-ampl-line shadow-ampl", className)}>
      {stages.map((stage) => (
        <li key={stage.title} className="bg-white p-6">
          <h3 className="text-[17px] font-medium text-ampl-deep">{stage.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ampl-muted">{stage.text}</p>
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
    <div className="relative min-h-svh">
      <SiteNav onSection={onSection} />

      <main data-light-surface className="ampl-surface relative z-10 px-6 pb-32 pt-28">
        <article className="mx-auto max-w-7xl">
          <a href={`#${backTo}`} className={cn("inline-flex min-h-11 items-center text-[15px] text-ampl-muted underline decoration-ampl-teal/40 underline-offset-4 transition-colors hover:text-ampl-teal", focusRing)}>
            Back to case studies
          </a>
          <ClientLogo className="mt-8 w-44 sm:w-56" />
          <h1 className="mt-8 max-w-5xl text-balance text-[clamp(40px,7vw,92px)] font-medium tracking-tight text-ampl-deep leading-[1.02] tracking-tight">
            {title}
          </h1>
          <p className="mt-8 max-w-2xl text-[20px] leading-relaxed text-ampl-muted">{problem}</p>
          <p className="mt-4 text-[15px] text-ampl-muted">{scope}</p>

          {children}

          <div className="mt-28 flex flex-wrap items-center gap-x-8 gap-y-5">
            <p className="text-[24px] font-medium tracking-tight text-ampl-deep">{closing}</p>
            <button
              type="button"
              onClick={openContact}
              className={cn("h-12 cursor-pointer rounded-[8px] bg-ampl-deep px-6 text-[15px] font-medium text-[#fff] transition-colors hover:bg-[#004f4f]", focusRing)}
            >
              Talk to us
            </button>
          </div>
        </article>
      </main>

      <div className="relative bg-[#003c3c]">
        <SiteFooter />
      </div>
    </div>
  )
}
