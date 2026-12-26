import { CaseStudyPage, Chapter, Flow, Points } from "@/components/case-study-page"
import { Branding, ClientIntro, FilingCalendar, Panel, Screen } from "@/components/case-study-parts"
import { COMPLIANCE, COMPLIANCE_PAGE as PAGE } from "@/data/case-studies"
import { ADMINISTRATOR_SCREEN, EMPLOYEE_SCREEN } from "@/data/compliance-screens"
import { cn } from "@/lib/utils"

/** The dashboard's default urgency colors. */
const URGENCY: Record<string, string> = {
  "3+ days away": "border-[#22a36a] bg-[#e7f7ee] text-[#13734b]",
  "Next 1-2 days": "border-[#eabe18] bg-[#fff2b9] text-[#6b4e00]",
  "Due today": "border-[#df5147] bg-[#ffebe9] text-[#af302a]",
  "Past due": "border-black bg-black text-[#fff]",
}

/** The days around one deadline, with the urgency label each day gets. */
function DeadlineStrip() {
  const { days, stripTitle, stripNote } = PAGE.administrator

  return (
    <Panel>
      <h3 className="text-[clamp(24px,2.6vw,32px)] font-medium tracking-tight text-ampl-deep leading-tight">{stripTitle}</h3>
      <ol className="mt-8 grid gap-2 sm:grid-cols-6">
        {days.map(({ day, label, mark }) => {
          return (
            <li
              key={day}
              className={cn(
                "flex items-center gap-5 rounded-[10px] border px-4 py-3 sm:min-h-36 sm:flex-col sm:items-start sm:gap-2 sm:py-4",
                URGENCY[label],
                mark && "ring-2 ring-ampl-deep",
              )}
            >
              <span className="w-9 text-[30px] font-medium tracking-tight leading-none tabular-nums">
                {day}
                <span className="sr-only"> July</span>
              </span>
              <span className="text-[14px] leading-snug">{label}</span>
              {mark && <span className="ml-auto text-right text-[14px] font-medium leading-snug sm:ml-0 sm:mt-auto sm:text-left">{mark}</span>}
            </li>
          )
        })}
      </ol>
      <p className="mt-6 max-w-2xl text-[14px] leading-relaxed text-ampl-muted">{stripNote}</p>
    </Panel>
  )
}

/** Full write-up of the compliance project (`#/case-studies/compliance`). */
export default function ComplianceCaseStudy({ onSection }: { onSection: (id: string) => void }) {
  return (
    <CaseStudyPage
      title={COMPLIANCE.title}
      problem={COMPLIANCE.problem}
      scope={PAGE.scope}
      backTo="study-compliance"
      closing="Running your filings from a spreadsheet?"
      onSection={onSection}
    >
      <p className="mt-8 max-w-2xl border-l-2 border-ampl-gold pl-5 text-[15px] leading-relaxed text-ampl-muted">
        <strong className="font-medium text-ampl-deep">{COMPLIANCE.status}.</strong> {COMPLIANCE.statusText}
      </p>

      <Screen shot={EMPLOYEE_SCREEN} className="mt-14" />

      <div className="mt-28 space-y-14 lg:mt-40">
        <ClientIntro />
        <Branding heading="h2" />
      </div>

      <Chapter title={PAGE.calendar.title} text={PAGE.calendar.text}>
        <div className="mt-12">
          <FilingCalendar />
        </div>
        <Points points={PAGE.calendar.points} className="md:grid-cols-3" />
        <p className="mt-10 max-w-2xl text-[14px] leading-relaxed text-ampl-muted">{PAGE.calendar.note}</p>
      </Chapter>

      <Chapter title={PAGE.employee.title} text={PAGE.employee.text}>
        <Points points={PAGE.employee.lists} className="md:grid-cols-3" />
        <div className="mt-12 max-w-2xl border-l-2 border-ampl-teal pl-5 text-[15px] leading-relaxed text-ampl-muted">
          <h3 className="text-[17px] text-ampl-deep">{PAGE.employee.exampleTitle}</h3>
          <p className="mt-2">{PAGE.employee.example}</p>
        </div>
      </Chapter>

      <Chapter title={PAGE.administrator.title} text={PAGE.administrator.text}>
        <Screen shot={ADMINISTRATOR_SCREEN} className="mt-12" />
        <div className="mt-16">
          <DeadlineStrip />
        </div>
        <Points points={PAGE.administrator.points} className="md:grid-cols-2" />
      </Chapter>

      <Chapter title={PAGE.system.title} text={PAGE.system.text}>
        <Flow stages={PAGE.system.flow} className="md:grid-cols-3" />
        <Points points={PAGE.system.points} className="md:grid-cols-3" />
      </Chapter>

      <Chapter title={PAGE.search.title} text={PAGE.search.text}>
        <Points points={PAGE.search.points} className="md:grid-cols-3" />
      </Chapter>

      <Chapter title={PAGE.reminders.title} text={PAGE.reminders.text}>
        <Flow stages={PAGE.reminders.stages} className="md:grid-cols-5" />
        <p className="mt-8 max-w-2xl text-[15px] leading-relaxed text-ampl-muted">{PAGE.reminders.note}</p>
      </Chapter>

      <Chapter title={PAGE.next.title} text={PAGE.next.text}>
        <Points points={PAGE.next.points} className="md:grid-cols-2 lg:grid-cols-3" />
      </Chapter>
    </CaseStudyPage>
  )
}
