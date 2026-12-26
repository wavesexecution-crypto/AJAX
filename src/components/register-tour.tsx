import { Screen } from "@/components/case-study-parts"
import { TOUR } from "@/data/register-tour"
import { cn } from "@/lib/utils"

/** Full-page screenshots span the row; smaller dialogs sit in one column. */
const WIDE = 1400

export function RegisterTour() {
  return (
    <div className="mt-16 space-y-24 lg:space-y-32">
      {TOUR.map((stop) => (
        <div key={stop.title}>
          <h3 className="max-w-2xl text-balance text-[clamp(24px,2.8vw,34px)] font-medium tracking-tight text-ampl-deep leading-[1.2]">{stop.title}</h3>
          {stop.text && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ampl-muted">{stop.text}</p>}
          <div className="mt-8 grid items-start gap-x-10 gap-y-12 lg:grid-cols-2">
            {stop.shots.map((shot) => (
              <Screen
                key={shot.title}
                shot={shot}
                className={cn(
                  shot.width > WIDE && "lg:col-span-2",
                  // A dialog on its own puts its caption alongside.
                  shot.width <= WIDE && stop.shots.length === 1 && "lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10",
                )}
              />
            ))}
          </div>
        </div>
      ))}
      <p className="text-[14px] text-ampl-muted">
        Map data ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" className="underline decoration-ampl-teal/40 underline-offset-4 hover:text-ampl-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ampl-deep">
          OpenStreetMap contributors
        </a>
        . City totals and circle sizes are fictional.
      </p>
    </div>
  )
}
