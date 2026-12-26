import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { PAYMENTS, STEPS } from "@/data/process"
import { useContactPopup } from "@/lib/contact-popup"
import { cn } from "@/lib/utils"

/** The route to a quotation, then the two payments drawn to scale. */
export function ProcessSection() {
  const openContact = useContactPopup()

  return (
    <section id="how-we-work" className="relative scroll-mt-10 px-6 pt-32">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-serif font-light text-white">How we work</h2>
        <p className="max-w-3xl text-balance text-[clamp(30px,4.6vw,56px)] font-serif font-light leading-[1.12] tracking-tight text-white">
          We don’t have a price list. We look at your system first, then quote.
        </p>

        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-12">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span aria-hidden="true" className="text-[32px] font-serif font-light leading-none tabular-nums text-white/60">{index + 1}</span>
              <h3 className="mt-4 text-[clamp(22px,2vw,27px)] font-serif font-light leading-tight text-white">{step.title}</h3>
              <p className="mt-3 max-w-sm text-[16px] leading-relaxed text-white/70">{step.text}</p>
            </li>
          ))}
        </ol>

        <LiquidMetalBorder className="mt-16 rounded-[32px]" thickness={2}>
          <div className="rounded-[32px] bg-black/40 p-6 backdrop-blur-2xl sm:p-10">
            <h3 className="text-[clamp(24px,2.6vw,32px)] font-serif font-light leading-tight text-white">You pay in two parts</h3>
            <div aria-hidden="true" className="mt-8 flex h-4 gap-1">
              {PAYMENTS.map((payment, index) => (
                <span key={payment.title} className={cn("rounded-full", index === 0 ? "bg-white" : "bg-white/30")} style={{ flexGrow: payment.share, flexBasis: 0 }} />
              ))}
            </div>
            <ul className="mt-6 grid gap-8 md:grid-cols-[2fr_3fr] md:gap-1">
              {PAYMENTS.map((payment) => (
                <li key={payment.title} className="md:pr-8">
                  <span className="block text-[clamp(44px,5vw,64px)] font-serif font-light leading-none tabular-nums text-white">{payment.share}%</span>
                  <h4 className="mt-4 text-[18px] text-white">{payment.title}</h4>
                  <p className="mt-2 max-w-sm text-[16px] leading-relaxed text-white/70">{payment.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </LiquidMetalBorder>

        <button
          type="button"
          onClick={openContact}
          className="mt-12 h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
        >
          Book a call
        </button>
      </div>
    </section>
  )
}
