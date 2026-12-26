import type { ReactNode } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { FilingCalendar, FirstRun, GroupChange } from "@/components/case-study-parts"
import { COMPLIANCE, COMPLIANCE_PATH, REGISTER, REGISTER_PATH, type Point } from "@/data/case-studies"
import { OVERVIEW } from "@/data/register-tour"

interface StudyProps {
  id: string
  title: string
  problem: string
  points: Point[]
  status: string
  statusText: string
  visual: ReactNode
  /** Link to the full write-up, when there is one. */
  href?: string
  children?: ReactNode
}

function Study({ id, title, problem, points, status, statusText, visual, href, children }: StudyProps) {
  return (
    <article aria-labelledby={id} className="mt-20 lg:mt-28">
      <div className="grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
        <div>
          <h4 id={id} className="scroll-mt-28 max-w-xl text-balance text-[clamp(28px,3.4vw,42px)] font-serif font-light leading-[1.15] tracking-tight text-white">
            {title}
          </h4>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-white/70">{problem}</p>
          <p className="mt-8 max-w-lg border-l-2 border-white pl-5 text-[15px] leading-relaxed text-white/70">
            <strong className="font-medium text-white">{status}.</strong> {statusText}
          </p>
          {href && (
            <a
              href={href}
              aria-describedby={id}
              className="mt-8 inline-flex h-12 items-center rounded-full border border-white/30 px-6 text-[15px] font-medium text-white transition-colors hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
            >
              Read the full case study
            </a>
          )}
        </div>
        {visual}
      </div>
      {children}
      <dl className="mt-12 grid gap-8 md:grid-cols-3 md:gap-10">
        {points.map((point) => (
          <div key={point.title}>
            <dt className="text-[17px] text-white">{point.title}</dt>
            <dd className="mt-2 text-[15px] leading-relaxed text-white/65">{point.text}</dd>
          </div>
        ))}
      </dl>
    </article>
  )
}

/** The dashboard's opening screen, linking to the full write-up. */
function OverviewShot() {
  return (
    <figure>
      <LiquidMetalBorder className="rounded-[16px] sm:rounded-[20px]" thickness={2}>
        <a
          href={REGISTER_PATH}
          aria-label="Read the full Benpose dashboard case study"
          className="block overflow-hidden rounded-[16px] bg-[#0c0c0c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 sm:rounded-[20px]"
        >
          <img src={OVERVIEW.src} width={OVERVIEW.width} height={OVERVIEW.height} alt={OVERVIEW.alt} loading="lazy" decoding="async" className="block h-auto w-full" />
        </a>
      </LiquidMetalBorder>
      <figcaption className="mt-4 text-[14px] text-white/65">The dashboard’s overview screen, with fictional data.</figcaption>
    </figure>
  )
}

export function CaseStudySection() {
  return (
    <section id="case-study" className="relative px-6 pb-32 pt-32">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-serif font-light text-white">Case Study</h2>
        <h3 className="text-[clamp(48px,9vw,120px)] font-serif font-light leading-none tracking-tight text-white">
          AMPL Capital
        </h3>
        <p className="mt-6 max-w-xl text-[19px] leading-relaxed text-white/70">
          Two jobs that lived in workbooks, rebuilt as dashboards.
        </p>

        <Study id="study-compliance" {...COMPLIANCE} href={COMPLIANCE_PATH} visual={<FilingCalendar />} />
        <Study id="study-register" {...REGISTER} href={REGISTER_PATH} visual={
            <div className="space-y-10">
              <OverviewShot />
              <GroupChange title="Two reasons a group’s total can move" />
            </div>
          }>
          <div className="mt-14">
            <FirstRun heading="h5" />
          </div>
        </Study>
      </div>
    </section>
  )
}
