import type { ReactNode } from "react"
import { Branding, ClientLogo, FilingCalendar, FirstRun, GroupChange, ScreenLink } from "@/components/case-study-parts"
import { CLIENT, COMPLIANCE, COMPLIANCE_PATH, QUOTE, REGISTER, REGISTER_PATH, type Point } from "@/data/case-studies"
import { EMPLOYEE_SCREEN } from "@/data/compliance-screens"
import { OVERVIEW, type Shot } from "@/data/register-tour"

interface StudyProps {
  id: string
  title: string
  problem: string
  points: Point[]
  status: string
  statusText: string
  screen: ReactNode
  visual: ReactNode
  /** Link to the full write-up. */
  href: string
  children?: ReactNode
}

function Study({ id, title, problem, points, status, statusText, screen, visual, href, children }: StudyProps) {
  return (
    <article aria-labelledby={id} className="mt-28 lg:mt-40">
      <h4 id={id} className="scroll-mt-28 text-balance text-[clamp(30px,4.2vw,52px)] font-medium leading-[1.1] tracking-tight text-ampl-deep">
        {title}
      </h4>
      <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-16">
        <p className="max-w-xl text-[19px] leading-relaxed text-ampl-muted">{problem}</p>
        <p className="max-w-xl border-l-2 border-ampl-gold pl-5 text-[15px] leading-relaxed text-ampl-muted">
          <strong className="font-semibold text-ampl-deep">{status}.</strong> {statusText}
        </p>
      </div>
      <div className="mt-10">{screen}</div>
      <div className="mt-14 grid gap-12 lg:grid-cols-2 lg:gap-16">
        {visual}
        <div className="lg:self-center">
          <dl className="grid gap-8">
            {points.map((point) => (
              <div key={point.title}>
                <dt className="text-[17px] font-medium text-ampl-deep">{point.title}</dt>
                <dd className="mt-2 max-w-lg text-[15px] leading-relaxed text-ampl-muted">{point.text}</dd>
              </div>
            ))}
          </dl>
          <a
            href={href}
            aria-describedby={id}
            className="mt-10 inline-flex h-12 items-center rounded-[8px] bg-ampl-deep px-6 text-[15px] font-medium text-white transition-colors hover:bg-[#004f4f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ampl-deep"
          >
            Read the full case study
          </a>
        </div>
      </div>
      {children}
    </article>
  )
}

/** A real dashboard screen, linking to the full write-up. */
function Preview({ shot, href, label, caption }: { shot: Shot; href: string; label: string; caption: string }) {
  return (
    <figure>
      <ScreenLink shot={shot} href={href} label={label} />
      <figcaption className="mt-4 text-[14px] text-ampl-muted">{caption}</figcaption>
    </figure>
  )
}

/** The client's words, signed under their right-hand end. */
function ClientQuote() {
  return (
    <figure className="mt-14 w-fit max-w-full lg:mt-20">
      <blockquote className="font-medium tracking-tight text-ampl-deep">
        <p>
          <span className="block text-[clamp(16px,4.9vw,44px)] leading-tight">“{QUOTE.lead}</span>{" "}
          <span className="ink-in mt-1 block whitespace-nowrap pb-[0.18em] text-[clamp(31px,10.2vw,112px)] leading-[1.05] tracking-[-0.045em]">{QUOTE.point}”</span>
        </p>
      </blockquote>
      <figcaption className="mt-5 text-right lg:mt-6">
        <span className="block text-[18px] font-semibold text-ampl-deep lg:text-[20px]">{QUOTE.name}</span>
        <span className="mt-1 block text-[15px] text-ampl-muted lg:text-[16px]">{QUOTE.role}</span>
      </figcaption>
    </figure>
  )
}

/** Set in AMPL's palette and typeface rather than ours, like the products it shows. */
export function CaseStudySection() {
  return (
    <section id="case-study" data-light-surface className="ampl-surface relative mt-32 px-6 pb-32 pt-28">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-medium tracking-tight text-ampl-teal">Case Study</h2>
        <h3>
          <ClientLogo className="w-[min(100%,560px)]" />
        </h3>
        <ClientQuote />
        <p className="mt-16 max-w-2xl text-[19px] leading-relaxed text-ampl-muted">{CLIENT.text}</p>
        <p className="mt-5 max-w-2xl text-[19px] font-medium leading-relaxed text-ampl-deep">
          Two jobs that lived in workbooks, rebuilt as dashboards.
        </p>
        <div className="mt-14">
          <Branding heading="h4" />
        </div>

        <Study
          id="study-compliance"
          {...COMPLIANCE}
          href={COMPLIANCE_PATH}
          screen={<Preview shot={EMPLOYEE_SCREEN} href={COMPLIANCE_PATH} label="Read the full Compliance dashboard case study" caption="The employee dashboard in a demonstration, showing the starting calendar." />}
          visual={<FilingCalendar />}
        />
        <Study
          id="study-register"
          {...REGISTER}
          href={REGISTER_PATH}
          screen={<Preview shot={OVERVIEW} href={REGISTER_PATH} label="Read the full Benpose dashboard case study" caption="The dashboard’s overview screen, with fictional data." />}
          visual={<GroupChange title="Two reasons a group’s total can move" />}
        >
          <div className="mt-14">
            <FirstRun heading="h5" />
          </div>
        </Study>
      </div>
    </section>
  )
}
