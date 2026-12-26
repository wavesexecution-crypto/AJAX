import type { ReactNode } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { COMPLIANCE, REGISTER } from "@/data/case-studies"
import { cn } from "@/lib/utils"

const number = new Intl.NumberFormat("en-IN")
const signed = (value: number) =>
  value === 0 ? "0" : `${value > 0 ? "+" : "−"}${number.format(Math.abs(value))}`

export function Panel({ children }: { children: ReactNode }) {
  return (
    <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
      <div className="rounded-[32px] bg-black/40 p-6 backdrop-blur-2xl sm:p-10">{children}</div>
    </LiquidMetalBorder>
  )
}

/** The source's worked example: why a group total and its members' holdings can move differently. */
export function GroupChange({ title }: { title: string }) {
  const memberChange = REGISTER.members.reduce((sum, m) => sum + m.after - m.before, 0)
  const joined = REGISTER.members.reduce((sum, m) => sum + (m.isNew ? m.before : 0), 0)

  return (
    <Panel>
      <p className="text-[clamp(24px,2.6vw,32px)] font-serif font-light leading-tight text-white">
        {title}
      </p>
      <table className="mt-8 w-full text-left text-[14px] tabular-nums sm:text-[15px]">
        <caption className="sr-only">Worked example with illustrative shares</caption>
        <thead className="text-[14px] text-white/65">
          <tr>
            <th scope="col" className="pb-3 font-normal">Holder</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">Before</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">After</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">Change</th>
          </tr>
        </thead>
        <tbody className="text-white">
          {REGISTER.members.map((member) => (
            <tr key={member.name} className="border-t border-white/15">
              <th scope="row" className="whitespace-nowrap py-3.5 font-normal">
                {member.name}
                {member.isNew && <span className="block text-[13px] leading-snug text-white/65">Just added</span>}
              </th>
              <td className="py-3.5 pl-3 text-right text-white/70">{number.format(member.before)}</td>
              <td className="py-3.5 pl-3 text-right text-white/70">{number.format(member.after)}</td>
              <td className="py-3.5 pl-3 text-right">{signed(member.after - member.before)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-2 grid grid-cols-2 gap-6 border-t border-white/40 pt-6">
        <div>
          <dt className="text-[14px] text-white/65">Group total</dt>
          <dd className="mt-1 text-[clamp(28px,3vw,38px)] font-serif font-light tabular-nums text-white/60">{signed(memberChange + joined)}</dd>
        </div>
        <div>
          <dt className="text-[14px] text-white/65">What members’ holdings did</dt>
          <dd className="mt-1 text-[clamp(28px,3vw,38px)] font-serif font-light tabular-nums text-white">{signed(memberChange)}</dd>
        </div>
      </dl>
      <p className="mt-5 text-[14px] leading-relaxed text-white/65">
        Member C already held those {joined} shares. Joining the group moved its total, not the holding, and the dashboard keeps the two apart. Illustrative figures.
      </p>
    </Panel>
  )
}

const RUN_FILLS = ["bg-white/55", "bg-white/20", "bg-white"]

export function FirstRun({ heading: Heading }: { heading: "h3" | "h5" }) {
  return (
    <div>
      <Heading className="text-[17px] text-white">The first live update, second by second</Heading>
      <div aria-hidden="true" className="mt-5 flex h-3 gap-1">
        {REGISTER.run.map((stage, index) => (
          <span key={stage.label} className={cn("rounded-full", RUN_FILLS[index])} style={{ flexGrow: stage.seconds, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-5 grid gap-3 text-[15px] md:grid-cols-3 md:gap-10">
        {REGISTER.run.map((stage, index) => (
          <li key={stage.label} className="flex items-baseline gap-3">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", RUN_FILLS[index])} />
            <span className="text-white/70">
              <span className="tabular-nums text-white">{stage.seconds.toFixed(2)} s</span> {stage.label}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-white/65">{REGISTER.runNote}</p>
    </div>
  )
}

/** One mark per filing: solid when it has a date, outlined when it needs one. */
export function FilingCalendar() {
  const total = COMPLIANCE.filings.reduce((sum, row) => sum + row.total, 0)
  const dated = COMPLIANCE.filings.reduce((sum, row) => sum + row.dated, 0)

  return (
    <Panel>
      <p className="text-[clamp(24px,2.6vw,32px)] font-serif font-light leading-tight text-white">
        {total} filings, one mark each
      </p>
      <p className="mt-2 text-[14px] text-white/65">{COMPLIANCE.calendar}</p>
      <div className="mt-8 space-y-6">
        {COMPLIANCE.filings.map((row) => (
          <div key={row.frequency}>
            <div className="flex justify-between gap-4 text-[15px]">
              <span className="text-white">{row.frequency}</span>
              <span className="tabular-nums text-white/65">{row.dated} of {row.total} dated</span>
            </div>
            <div aria-hidden="true" className="mt-2.5 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 sm:gap-1.5">
              {Array.from({ length: row.total }, (_, index) => (
                <span
                  key={index}
                  className={cn("h-5 rounded-[3px] sm:h-6", index < row.dated ? "bg-white" : "border border-white/40")}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[14px] text-white/70">
        <li className="flex items-center gap-2.5">
          <span aria-hidden="true" className="h-4 w-3 rounded-[3px] bg-white" />
          {dated} have a date
        </li>
        <li className="flex items-center gap-2.5">
          <span aria-hidden="true" className="h-4 w-3 rounded-[3px] border border-white/40" />
          {total - dated} need a date or a decision on whether they apply
        </li>
      </ul>
    </Panel>
  )
}
