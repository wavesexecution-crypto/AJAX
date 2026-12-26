import { CaseStudyPage, Chapter, Flow, Points } from "@/components/case-study-page"
import { FilingCalendar, Panel } from "@/components/case-study-parts"
import { COMPLIANCE, COMPLIANCE_PAGE as PAGE } from "@/data/case-studies"
import { cn } from "@/lib/utils"

/** The days around one deadline, with the urgency label each day gets. */
function DeadlineStrip() {
  const { days, stripTitle, stripNote } = PAGE.administrator

  return (
    <Panel>
      <h3 className="text-[clamp(24px,2.6vw,32px)] font-serif font-light leading-tight">{stripTitle}</h3>
      <ol className="mt-8 grid gap-2 sm:grid-cols-6">
        {days.map(({ day, label, mark }) => {
          const due = mark === "Due date"
          return (
            <li
              key={day}
              className={cn(
                "flex items-center gap-5 rounded-[14px] border px-4 py-3 sm:min-h-36 sm:flex-col sm:items-start sm:gap-2 sm:py-4",
                due ? "border-white bg-white text-black" : mark ? "border-white" : "border-white/20",
              )}
            >
              <span className="w-9 text-[30px] font-serif font-light leading-none tabular-nums">
                {day}
                <span className="sr-only"> July</span>
              </span>
              <span className={cn("text-[14px] leading-snug", due ? "text-black/75" : "text-white/70")}>{label}</span>
              {mark && <span className="ml-auto text-right text-[14px] font-medium leading-snug sm:ml-0 sm:mt-auto sm:text-left">{mark}</span>}
            </li>
          )
        })}
      </ol>
      <p className="mt-6 max-w-2xl text-[14px] leading-relaxed text-white/65">{stripNote}</p>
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
      <p className="mt-8 max-w-2xl border-l-2 border-white pl-5 text-[15px] leading-relaxed text-white/70">
        <strong className="font-medium text-white">{COMPLIANCE.status}.</strong> {COMPLIANCE.statusText}
      </p>

      <Chapter title={PAGE.calendar.title} text={PAGE.calendar.text}>
        <div className="mt-12">
          <FilingCalendar />
        </div>
        <Points points={PAGE.calendar.points} className="md:grid-cols-3" />
      </Chapter>

      <Chapter title={PAGE.employee.title} text={PAGE.employee.text}>
        <Points points={PAGE.employee.lists} className="md:grid-cols-3" />
        <div className="mt-12 max-w-2xl border-l-2 border-white/40 pl-5 text-[15px] leading-relaxed text-white/65">
          <h3 className="text-[17px] text-white">{PAGE.employee.exampleTitle}</h3>
          <p className="mt-2">{PAGE.employee.example}</p>
        </div>
      </Chapter>

      <Chapter title={PAGE.administrator.title} text={PAGE.administrator.text}>
        <div className="mt-12">
          <DeadlineStrip />
        </div>
        <Points points={PAGE.administrator.points} className="md:grid-cols-2" />
      </Chapter>

      <Chapter title={PAGE.reminders.title} text={PAGE.reminders.text}>
        <Flow stages={PAGE.reminders.stages} className="md:grid-cols-5" />
        <p className="mt-8 max-w-2xl text-[15px] leading-relaxed text-white/65">{PAGE.reminders.note}</p>
      </Chapter>

      <Chapter title={PAGE.system.title} text={PAGE.system.text}>
        <Flow stages={PAGE.system.flow} className="md:grid-cols-3" />
        <Points points={PAGE.system.points} className="md:grid-cols-3" />
      </Chapter>

      <Chapter title={PAGE.next.title} text={PAGE.next.text}>
        <Points points={PAGE.next.points} className="md:grid-cols-2" />
      </Chapter>
    </CaseStudyPage>
  )
}
