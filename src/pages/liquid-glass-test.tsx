import { useRef } from "react"
import { LiquidGlassCard } from "@/components/ui/liquid-glass-card"

export default function LiquidGlassTest() {
  const bgRef = useRef<HTMLImageElement>(null)

  return (
    <div className="min-h-screen bg-[#0f172a] flex items-center justify-center p-8">
      <div className="relative max-w-4xl w-full space-y-8">
        {/* Background image layer */}
        <div className="relative h-80 w-full rounded-2xl overflow-hidden shadow-2xl border border-white/10">
          <img
            ref={bgRef}
            src="https://images.unsplash.com/photo-1472851294608-062f824d29cc?q=80&w=1600&auto=format&fit=crop"
            alt="Background landscape"
            className="w-full h-full object-cover"
          />
          {/* Fallback text if image fails */}
          <div className="absolute inset-0 flex items-center justify-center text-white text-4xl font-bold bg-black/20">
            Landscape Image
          </div>
        </div>

        {/* Glass card overlay positioned over the image */}
        <LiquidGlassCard
          className="absolute -top-16 left-1/2 -translate-x-1/2 p-8 max-w-md w-full shadow-2xl"
          background={bgRef.current}
        >
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold">
                S
              </div>
              <div>
                <h2 className="text-xl font-semibold text-white tracking-tight">Seai.</h2>
                <p className="text-xs text-white/70 uppercase tracking-wider">
                  Automation Service Business
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-6">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <p className="text-xs text-white/50 uppercase tracking-wider mb-2">
                  Hours Saved / Wk
                </p>
                <p className="text-3xl font-light text-white">124</p>
              </div>
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <p className="text-xs text-white/50 uppercase tracking-wider mb-2">
                  Cost Reduced / Mo
                </p>
                <p className="text-3xl font-light text-white">$4,800</p>
              </div>
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <p className="text-xs text-white/50 uppercase tracking-wider mb-2">
                  Steps Automated
                </p>
                <p className="text-3xl font-light text-white">89</p>
              </div>
            </div>

            <p className="text-sm text-white/60 leading-relaxed">
              Real-time liquid glass card using glasskit-js svg-clone mode.
              Works in Safari with actual refraction, not just blur.
            </p>
          </div>
        </LiquidGlassCard>
      </div>
    </div>
  )
}
