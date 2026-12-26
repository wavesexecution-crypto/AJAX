import type { ReactNode } from "react"
import logo from "@/assets/ampl-capital-logo.webp"
import { BRANDING, CLIENT, COMPLIANCE, REGISTER } from "@/data/case-studies"
import type { Shot } from "@/data/register-tour"
import { cn } from "@/lib/utils"

const number = new Intl.NumberFormat("en-IN")
const signed = (value: number) =>
  value === 0 ? "0" : `${value > 0 ? "+" : "−"}${number.format(Math.abs(value))}`

/** The dashboards’ own green and red for increases and decreases. The sign carries the meaning too. */
const changeColor = (value: number) => (value > 0 ? "text-[#1e7a4c]" : value < 0 ? "text-[#b3261e]" : "text-ampl-muted")

export function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[12px] border border-ampl-line bg-white p-6 shadow-ampl sm:p-10">{children}</div>
  )
}

/** The source's worked example: why a group total and its members' holdings can move differently. */
export function GroupChange({ title }: { title: string }) {
  const memberChange = REGISTER.members.reduce((sum, m) => sum + m.after - m.before, 0)
  const joined = REGISTER.members.reduce((sum, m) => sum + (m.isNew ? m.before : 0), 0)

  return (
    <Panel>
      <p className="text-[clamp(24px,2.6vw,32px)] font-medium tracking-tight leading-tight text-ampl-deep">
        {title}
      </p>
      <table className="mt-8 w-full text-left text-[14px] tabular-nums sm:text-[15px]">
        <caption className="sr-only">Worked example with illustrative shares</caption>
        <thead className="text-[14px] text-ampl-muted">
          <tr>
            <th scope="col" className="pb-3 font-normal">Holder</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">Before</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">After</th>
            <th scope="col" className="pb-3 pl-3 text-right font-normal">Change</th>
          </tr>
        </thead>
        <tbody className="text-ampl-deep">
          {REGISTER.members.map((member) => (
            <tr key={member.name} className="border-t border-ampl-line">
              <th scope="row" className="whitespace-nowrap py-3.5 font-normal">
                {member.name}
                {member.isNew && <span className="block text-[13px] leading-snug text-ampl-muted">Just added</span>}
              </th>
              <td className="py-3.5 pl-3 text-right text-ampl-muted">{number.format(member.before)}</td>
              <td className="py-3.5 pl-3 text-right text-ampl-muted">{number.format(member.after)}</td>
              <td className={cn("py-3.5 pl-3 text-right font-medium", changeColor(member.after - member.before))}>{signed(member.after - member.before)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-2 grid grid-cols-2 gap-6 border-t border-ampl-line pt-6">
        <div>
          <dt className="text-[14px] text-ampl-muted">Group total</dt>
          <dd className="mt-1 text-[clamp(28px,3vw,38px)] font-medium tracking-tight tabular-nums text-ampl-muted">{signed(memberChange + joined)}</dd>
        </div>
        <div>
          <dt className="text-[14px] text-ampl-muted">What members’ holdings did</dt>
          <dd className="mt-1 text-[clamp(28px,3vw,38px)] font-medium tracking-tight tabular-nums text-ampl-deep">{signed(memberChange)}</dd>
        </div>
      </dl>
      <p className="mt-5 text-[14px] leading-relaxed text-ampl-muted">
        Member C already held those {joined} shares. Joining the group moved its total, not the holding, and the dashboard keeps the two apart. Illustrative figures.
      </p>
    </Panel>
  )
}

const RUN_FILLS = ["bg-ampl-teal", "bg-ampl-gold", "bg-ampl-deep"]

export function FirstRun({ heading: Heading }: { heading: "h3" | "h5" }) {
  return (
    <div>
      <Heading className="text-[17px] text-ampl-deep">The first live update, second by second</Heading>
      <div aria-hidden="true" className="mt-5 flex h-3 gap-1">
        {REGISTER.run.map((stage, index) => (
          <span key={stage.label} className={cn("rounded-full", RUN_FILLS[index])} style={{ flexGrow: stage.seconds, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-5 grid gap-3 text-[15px] md:grid-cols-3 md:gap-10">
        {REGISTER.run.map((stage, index) => (
          <li key={stage.label} className="flex items-baseline gap-3">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", RUN_FILLS[index])} />
            <span className="text-ampl-muted">
              <span className="tabular-nums text-ampl-deep">{stage.seconds.toFixed(2)} s</span> {stage.label}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-ampl-muted">{REGISTER.runNote}</p>
    </div>
  )
}

/** One mark per filing: solid when it has a date, outlined when it needs one. */
export function FilingCalendar() {
  const total = COMPLIANCE.filings.reduce((sum, row) => sum + row.total, 0)
  const dated = COMPLIANCE.filings.reduce((sum, row) => sum + row.dated, 0)

  return (
    <Panel>
      <p className="text-[clamp(24px,2.6vw,32px)] font-medium tracking-tight leading-tight text-ampl-deep">
        {total} filings, one mark each
      </p>
      <p className="mt-2 text-[14px] text-ampl-muted">{COMPLIANCE.calendar}</p>
      <div className="mt-8 space-y-6">
        {COMPLIANCE.filings.map((row) => (
          <div key={row.frequency}>
            <div className="flex justify-between gap-4 text-[15px]">
              <span className="text-ampl-deep">{row.frequency}</span>
              <span className="tabular-nums text-ampl-muted">{row.dated} of {row.total} dated</span>
            </div>
            <div aria-hidden="true" className="mt-2.5 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 sm:gap-1.5">
              {Array.from({ length: row.total }, (_, index) => (
                <span
                  key={index}
                  className={cn("h-5 rounded-[3px] sm:h-6", index < row.dated ? "bg-ampl-teal" : "border border-ampl-teal/45 bg-ampl-soft")}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[14px] text-ampl-muted">
        <li className="flex items-center gap-2.5">
          <span aria-hidden="true" className="h-4 w-3 rounded-[3px] bg-ampl-teal" />
          {dated} have a date
        </li>
        <li className="flex items-center gap-2.5">
          <span aria-hidden="true" className="h-4 w-3 rounded-[3px] border border-ampl-teal/45 bg-ampl-soft" />
          {total - dated} need a date or a decision on whether they apply
        </li>
      </ul>
    </Panel>
  )
}

/** The real screenshot in its own colors, linking to `href`. Only AMPL's logo appears in these. */
export function ScreenLink({ shot, href, label, newTab }: { shot: Shot; href: string; label: string; newTab?: boolean }) {
  return (
    <a
      href={href}
      {...(newTab && { target: "_blank", rel: "noopener" })}
      aria-label={label}
      className="block overflow-hidden rounded-[12px] border border-ampl-line bg-white shadow-ampl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ampl-deep"
    >
      <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading="lazy" decoding="async" className="block h-auto w-full" />
    </a>
  )
}

/** One captioned screenshot. It opens full size, since the text inside is small on a phone. */
export function Screen({ shot, className }: { shot: Shot; className?: string }) {
  return (
    <figure className={className}>
      <ScreenLink shot={shot} href={shot.src} label={`Open the ${shot.title} screenshot full size in a new tab`} newTab />
      <figcaption className="mt-5 max-w-2xl text-[15px] leading-relaxed text-ampl-muted">
        <span className="block text-[17px] font-medium text-ampl-deep">{shot.title}</span>
        <span className="mt-1.5 block">{shot.text}</span>
      </figcaption>
    </figure>
  )
}

/** AMPL Capital's logo, in the teal its dashboards use. */
export function ClientLogo({ className }: { className?: string }) {
  return <img src={logo} width={1000} height={298} alt={CLIENT.name} className={cn("h-auto", className)} />
}

/** Who the client is, for readers who have not heard of them. */
export function ClientIntro() {
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:gap-16">
      <h2 className="text-[clamp(28px,3.4vw,44px)] font-medium leading-[1.12] tracking-tight text-ampl-deep">{CLIENT.title}</h2>
      <p className="max-w-xl text-[17px] leading-relaxed text-ampl-muted">{CLIENT.text}</p>
    </div>
  )
}

/** The no-Seai-logo statement beside AMPL's palette, each color sized by how much of the interface it covers. */
export function Branding({ heading: Heading }: { heading: "h2" | "h4" }) {
  return (
    <div className="grid overflow-hidden rounded-[12px] border border-ampl-line bg-white shadow-ampl lg:grid-cols-2">
      <div className="p-6 sm:p-10 lg:py-14">
        <Heading className="max-w-lg text-balance text-[clamp(28px,3.4vw,44px)] font-medium leading-[1.12] tracking-tight text-ampl-deep">{BRANDING.title}</Heading>
        <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-ampl-muted">{BRANDING.text}</p>
        <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-ampl-muted">{BRANDING.palette}</p>
      </div>
      <ul className="flex min-h-80 flex-col">
        {BRANDING.colors.map((color) => (
          <li
            key={color.hex}
            className={cn("flex items-end justify-between gap-4 px-6 py-4 text-[15px] sm:px-10", color.dark ? "text-white" : "text-ampl-ink")}
            style={{ backgroundColor: color.hex, flexGrow: color.share }}
          >
            <span><span className="font-medium">{color.name}</span><span className="block text-[14px]">{color.use}</span></span>
            <span className="tabular-nums">{color.hex}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
