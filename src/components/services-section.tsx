import type { SVGProps } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { SERVICES, type ServiceId } from "@/data/services"
import { useContactPopup } from "@/lib/contact-popup"

type XY = readonly [number, number]

/** One small system, drawn once per service: planned, redrawn, running. */
const NODES: XY[] = [[40, 90], [120, 40], [120, 140], [200, 40], [200, 140], [280, 90]]
/** The same six parts before the redesign. */
const TANGLED: XY[] = [[66, 146], [238, 26], [84, 48], [146, 158], [262, 134], [158, 78]]
const LINKS = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]] as const
const ROUTES = ["M40 90 120 40H200L280 90", "M40 90 120 140H200L280 90"]

function Links({ at, ...line }: { at: XY[] } & SVGProps<SVGGElement>) {
  return (
    <g stroke="white" strokeWidth="1.5" {...line}>
      {LINKS.map(([from, to]) => (
        <line key={`${from}-${to}`} x1={at[from][0]} y1={at[from][1]} x2={at[to][0]} y2={at[to][1]} />
      ))}
    </g>
  )
}

function Parts(props: SVGProps<SVGGElement>) {
  return (
    <g stroke="white" strokeWidth="1.5" {...props}>
      {NODES.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x - 19} y={y - 13} width="38" height="26" rx="7" />
      ))}
    </g>
  )
}

function Drawing({ service }: { service: ServiceId }) {
  return (
    <svg viewBox="0 0 320 180" fill="none" aria-hidden="true" className="w-full max-w-sm">
      {service === "architecture" && (
        <>
          <Links at={NODES} strokeDasharray="3 5" strokeOpacity="0.6" />
          <Parts fill="#0b0b0b" strokeDasharray="3 4" strokeOpacity="0.85" />
        </>
      )}
      {service === "design" && (
        <>
          <Links at={TANGLED} strokeOpacity="0.28" />
          <g fill="#0b0b0b" stroke="white" strokeOpacity="0.28" strokeWidth="1.5">
            {TANGLED.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="6" />)}
          </g>
          <Links at={NODES} />
          <Parts fill="#0b0b0b" />
        </>
      )}
      {service === "automation" && (
        <>
          <Links at={NODES} strokeOpacity="0.6" />
          <g fill="white" className="motion-reduce:hidden">
            {ROUTES.map((route, index) => (
              <circle key={route} r="4.5">
                <animateMotion path={route} dur="4s" begin={`${index * -1.7 - 0.5}s`} repeatCount="indefinite" />
              </circle>
            ))}
          </g>
          <Parts fill="white" />
        </>
      )}
    </svg>
  )
}

export function ServicesSection() {
  const openContact = useContactPopup()

  return (
    <section id="services" className="relative px-6 pt-24">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-serif font-light text-white">Services</h2>
        <p className="max-w-3xl text-balance text-[clamp(30px,4.6vw,56px)] font-serif font-light leading-[1.12] tracking-tight text-white">
          We plan the system, design it properly, then make it run itself.
        </p>

        <LiquidMetalBorder className="mt-12 rounded-[32px]" thickness={2}>
          <ul className="grid rounded-[32px] bg-black/40 backdrop-blur-2xl lg:grid-cols-3">
            {SERVICES.map((service) => (
              <li
                key={service.id}
                className="border-white/15 p-6 not-first:border-t sm:p-10 sm:max-lg:grid sm:max-lg:grid-cols-2 sm:max-lg:items-center sm:max-lg:gap-10 lg:not-first:border-l lg:not-first:border-t-0"
              >
                <Drawing service={service.id} />
                <div className="max-sm:mt-8 lg:mt-8">
                  <h3 className="text-[clamp(24px,2.2vw,30px)] font-serif font-light leading-tight text-white">{service.name}</h3>
                  <p className="mt-3 max-w-md text-[16px] leading-relaxed text-white/70">{service.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </LiquidMetalBorder>

        <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-5">
          <p className="text-[20px] font-serif font-light text-white">Building something new, or fixing something old?</p>
          <button
            type="button"
            onClick={openContact}
            className="h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            Talk to us
          </button>
        </div>
      </div>
    </section>
  )
}
