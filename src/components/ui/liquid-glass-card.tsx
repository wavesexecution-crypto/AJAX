"use client"

import { useEffect, useRef } from "react"
import LiquidGlass from "glasskit-js"

export interface LiquidGlassCardProps {
  children?: React.ReactNode
  className?: string
  frost?: number
  refraction?: number
  depth?: number
  background?: Element | string | null
}

/**
 * LiquidGlassCard using glasskit-js svg-clone mode.
 * Works in Safari via SVG clone/lens engine for real refraction.
 */
export function LiquidGlassCard({
  children,
  className,
  frost = 16,
  refraction = 120,
  depth = 24,
  background = null,
}: LiquidGlassCardProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const glass = LiquidGlass.apply(el, {
      mode: "svg-clone",
      frost: frost,
      refraction: refraction,
      depth: depth,
      tint: "255,255,255",
      tintOpacity: 0.1,
      sheen: 0.6,
      bevel: 1,
      background: background,
    })

    return () => {
      glass.destroy()
    }
  }, [frost, refraction, depth, background])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: "24px",
      }}
    >
      {children}
    </div>
  )
}
