import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { TOUR, type Shot } from "@/data/register-tour"
import { cn } from "@/lib/utils"

/** Full-page screenshots span the row; smaller dialogs sit in one column. */
const WIDE = 1400

/** One screenshot. It opens full size, since the text inside is small on a phone. */
function Screen({ shot, className }: { shot: Shot; className?: string }) {
  return (
    <figure className={className}>
      <LiquidMetalBorder className="rounded-[16px] sm:rounded-[20px]" thickness={2}>
        <a
          href={shot.src}
          target="_blank"
          rel="noopener"
          aria-label={`Open the ${shot.title} screenshot full size in a new tab`}
          className="block overflow-hidden rounded-[16px] bg-[#0c0c0c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 sm:rounded-[20px]"
        >
          <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading="lazy" decoding="async" className="block h-auto w-full" />
        </a>
      </LiquidMetalBorder>
      <figcaption className="mt-5 max-w-2xl text-[15px] leading-relaxed text-white/65">
        <span className="block text-[17px] text-white">{shot.title}</span>
        <span className="mt-1.5 block">{shot.text}</span>
      </figcaption>
    </figure>
  )
}

export function RegisterTour() {
  return (
    <div className="mt-16 space-y-24 lg:space-y-32">
      {TOUR.map((stop) => (
        <div key={stop.title}>
          <h3 className="max-w-2xl text-balance text-[clamp(24px,2.8vw,34px)] font-serif font-light leading-[1.2]">{stop.title}</h3>
          {stop.text && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-white/70">{stop.text}</p>}
          <div className="mt-8 grid items-start gap-x-10 gap-y-12 lg:grid-cols-2">
            {stop.shots.map((shot) => (
              <Screen
                key={shot.title}
                shot={shot}
                className={cn(
                  shot.width > WIDE && "lg:col-span-2",
                  // A dialog on its own row puts its caption alongside.
                  shot.width <= WIDE && stop.shots[0].width > WIDE && "lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10",
                )}
              />
            ))}
          </div>
        </div>
      ))}
      <p className="text-[14px] text-white/65">
        Map data ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" className="underline decoration-white/40 underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70">
          OpenStreetMap contributors
        </a>
        . City totals and circle sizes are fictional.
      </p>
    </div>
  )
}
