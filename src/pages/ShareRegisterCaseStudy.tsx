import { Branding, ClientIntro, FirstRun, GroupChange, Panel, Screen } from "@/components/case-study-parts"
import { CaseStudyPage, Chapter, Flow, Points } from "@/components/case-study-page"
import { RegisterTour } from "@/components/register-tour"
import { REGISTER, REGISTER_PAGE as PAGE } from "@/data/case-studies"
import { OVERVIEW, TOUR_INTRO } from "@/data/register-tour"
import { cn } from "@/lib/utils"

const shares = new Intl.NumberFormat("en-IN")

/** One series on a zero baseline; every point is labelled, so there is no legend or tooltip. */
function BalanceChart() {
  const { weeks, title, caption } = PAGE.balances
  const max = 1400
  const points = weeks.map((week, index) => ({
    ...week,
    x: ((index + 0.5) / weeks.length) * 100,
    y: 100 - (week.shares / max) * 100,
  }))

  return (
    <Panel>
      <h2 className="text-[clamp(24px,2.6vw,32px)] font-medium tracking-tight text-ampl-deep leading-tight">{title}</h2>
      <div aria-hidden="true" className="mt-8">
        <div className="relative h-60 border-b border-ampl-line sm:h-72">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline
              points={points.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="var(--color-ampl-teal)"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p) => (
            <div key={p.label} className="absolute" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ampl-teal ring-4 ring-[#fff]" />
              <span className="absolute bottom-3.5 -translate-x-1/2 text-[17px] tabular-nums">{shares.format(p.shares)}</span>
              {p.note && (
                <span className="absolute top-4 w-max max-w-24 -translate-x-1/2 text-center text-[14px] leading-tight text-ampl-muted sm:max-w-none">{p.note}</span>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-4 text-center text-[14px] text-ampl-muted">
          {weeks.map((week) => <span key={week.label}>{week.label}</span>)}
        </div>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Week</th><th scope="col">Shares</th></tr></thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.label}><th scope="row">{week.label}</th><td>{shares.format(week.shares)}{week.note && `, ${week.note.toLowerCase()}`}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-6 max-w-2xl text-[14px] leading-relaxed text-ampl-muted">{caption}</p>
    </Panel>
  )
}

/** The route from the overview to one member's record, using Member B from the worked example. */
function InvestigationPath() {
  const member = REGISTER.members[1]
  const rows = [
    ["Previous balance", shares.format(member.before)],
    ["Current balance", shares.format(member.after)],
    ["Change in holdings", `+${shares.format(member.after - member.before)}`],
  ]
  const { path, pathNote } = PAGE.design

  return (
    <Panel>
      <ol className="grid gap-2 sm:grid-cols-3">
        {path.map((step, index) => (
          <li
            key={step}
            className={cn(
              "rounded-[8px] px-5 py-3 text-center text-[15px]",
              index === path.length - 1 ? "bg-ampl-deep text-[#fff]" : "border border-ampl-line text-ampl-muted",
            )}
          >
            {step}
          </li>
        ))}
      </ol>
      <div className="mt-8 flex items-baseline justify-between gap-4">
        <h3 className="text-[22px] font-medium tracking-tight text-ampl-deep">{member.name}</h3>
        <span className="text-[14px] text-ampl-muted">Latest week</span>
      </div>
      <dl className="mt-4 text-[15px]">
        {rows.map(([label, value], index) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-t border-ampl-line py-3.5">
            <dt className="text-ampl-muted">{label}</dt>
            <dd className={cn("tabular-nums", index === 2 && "text-[24px] font-medium tracking-tight")}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[14px] leading-relaxed text-ampl-muted">{pathNote}</p>
    </Panel>
  )
}

/** Full write-up of the Benpose project (`#/case-studies/share-register`). */
export default function ShareRegisterCaseStudy({ onSection }: { onSection: (id: string) => void }) {
  return (
    <CaseStudyPage
      title={REGISTER.title}
      problem={REGISTER.problem}
      scope={PAGE.scope}
      backTo="study-register"
      closing="Have a workbook that has outgrown itself?"
      onSection={onSection}
    >
      <Screen shot={OVERVIEW} className="mt-14" />

      <div className="mt-28 space-y-14 lg:mt-40">
        <ClientIntro />
        <Branding heading="h2" />
      </div>

      <div className="mt-28 lg:mt-40">
        <BalanceChart />
      </div>

      <Chapter title={PAGE.problem.title} text={PAGE.problem.text}>
        <div className="mt-12">
          <GroupChange title="A worked example" />
        </div>
        <Points points={PAGE.problem.points} className="md:grid-cols-3" />
      </Chapter>

      <Chapter title={PAGE.design.title} text={PAGE.design.text}>
        <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
          <InvestigationPath />
          <Points points={PAGE.design.points} className="mt-0 content-center sm:grid-cols-2 md:gap-x-10" />
        </div>
      </Chapter>

      <Chapter title={TOUR_INTRO.title} text={TOUR_INTRO.text}>
        <RegisterTour />
      </Chapter>

      <Chapter title={PAGE.engineering.title} text={PAGE.engineering.text}>
        <Flow stages={PAGE.engineering.flow} className="md:grid-cols-4" />
        <h3 className="mt-16 text-[24px] font-medium tracking-tight text-ampl-deep">What each upload goes through</h3>
        <ol className="mt-8 grid gap-10 md:grid-cols-2 md:gap-x-16">
          {PAGE.engineering.steps.map((step, index) => (
            <li key={step.title} className="flex gap-6">
              <span aria-hidden="true" className="w-6 shrink-0 text-[32px] font-medium tracking-tight leading-none tabular-nums text-ampl-muted">{index + 1}</span>
              <div>
                <h4 className="text-[17px] font-medium text-ampl-deep">{step.title}</h4>
                <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ampl-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-12 max-w-2xl text-[15px] leading-relaxed text-ampl-muted">{PAGE.engineering.implementation}</p>
      </Chapter>

      <Chapter title={PAGE.results.title} text={PAGE.results.text}>
        <div className="mt-12">
          <FirstRun heading="h3" />
        </div>
        <Points points={PAGE.results.points} className="md:grid-cols-3" />
      </Chapter>
    </CaseStudyPage>
  )
}
