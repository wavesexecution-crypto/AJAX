import { liquidMetalFragmentShader, ShaderMount } from "@paper-design/shaders";
import { useEffect, useRef } from "react";
import type { HTMLAttributes, RefObject } from "react";

import { cn } from "@/lib/utils";

const LIQUID_METAL_UNIFORMS = {
  u_repetition: 3,
  u_softness: 1,
  u_shiftRed: 0,
  u_shiftBlue: 0,
  u_distortion: 0,
  u_contour: 0,
  u_angle: 45,
  u_scale: 8,
  u_shape: 0,
  u_offsetX: 0.1,
  u_offsetY: -0.1,
};

function useLiquidMetal(
  ref: RefObject<HTMLDivElement | null>,
  speed = 0.6,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let mount: ShaderMount | null = null;
    const start = () => {
      if (mount) return;
      try {
        mount = new ShaderMount(
          el,
          liquidMetalFragmentShader,
          LIQUID_METAL_UNIFORMS,
          undefined,
          speed,
        );
      } catch (error) {
        console.error("Liquid metal shader failed:", error);
      }
    };
    const stop = () => {
      mount?.dispose();
      mount = null;
    };

    // Browsers cap live WebGL contexts per page (lowest on phones), so
    // only borders on or near the screen keep one.
    const observer = new IntersectionObserver(
      (entries) => (entries[entries.length - 1].isIntersecting ? start() : stop()),
      { rootMargin: "200px" },
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      stop();
    };
  }, [ref, speed]);
}

export interface LiquidMetalBorderProps
  extends HTMLAttributes<HTMLDivElement> {
  /** Border thickness in pixels. */
  thickness?: number;
  speed?: number;
}

/**
 * Wraps content with a live liquid-metal border.
 * The shader is masked down to the border ring so the content stays transparent.
 */
export function LiquidMetalBorder({
  thickness = 1,
  speed = 0.6,
  className,
  children,
  ...props
}: LiquidMetalBorderProps) {
  const shaderRef = useRef<HTMLDivElement>(null);
  useLiquidMetal(shaderRef, speed);

  return (
    <div className={cn("relative", className)} {...props}>
      {children}
      <div
        ref={shaderRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          borderRadius: "inherit",
          padding: thickness,
          WebkitMask:
            "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          maskComposite: "exclude",
        }}
      />
    </div>
  );
}

export interface LiquidMetalLineProps {
  className?: string;
  thickness?: number;
  speed?: number;
}

/** A full-width live liquid-metal divider line. */
export function LiquidMetalLine({
  className,
  thickness = 1,
  speed = 0.6,
}: LiquidMetalLineProps) {
  const shaderRef = useRef<HTMLDivElement>(null);
  useLiquidMetal(shaderRef, speed);

  return (
    <div
      ref={shaderRef}
      aria-hidden="true"
      className={cn("pointer-events-none relative w-full", className)}
      style={{ height: thickness }}
    />
  );
}
