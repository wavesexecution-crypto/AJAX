// Adapted from @johuniq's Liquid Metal Button for hash navigation.
import { liquidMetalFragmentShader, ShaderMount } from "@paper-design/shaders";
import { useEffect, useRef, type ReactNode } from "react";

interface LiquidMetalButtonProps {
  label: string;
  href: string;
  iconOnly?: boolean;
  children?: ReactNode;
}

export function LiquidMetalButton({ label, href, iconOnly, children }: LiquidMetalButtonProps) {
  const rim = useRef<HTMLSpanElement>(null);
  const shader = useRef<ShaderMount | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const target = rim.current;
    if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      shader.current = new ShaderMount(target, liquidMetalFragmentShader, {
        u_repetition: 4,
        u_softness: 0.5,
        u_shiftRed: 0.3,
        u_shiftBlue: 0.3,
        u_distortion: 0,
        u_contour: 0,
        u_angle: 45,
        u_scale: 8,
        u_shape: 1,
        u_offsetX: 0.1,
        u_offsetY: -0.1,
      }, undefined, 0.6);
    } catch {
      // The CSS silver rim also works without WebGL.
      target.replaceChildren();
    }
    return () => {
      clearTimeout(timer.current);
      shader.current?.dispose();
      shader.current = null;
    };
  }, []);

  return (
    <a className="liquid" href={href} aria-label={label} title={label}
      onMouseEnter={() => shader.current?.setSpeed(1)}
      onMouseLeave={() => shader.current?.setSpeed(0.6)}
      onClick={event => {
        const link = event.currentTarget;
        shader.current?.setSpeed(2.4);
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          shader.current?.setSpeed(link.matches(":hover") ? 1 : 0.6);
        }, 300);
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const rect = link.getBoundingClientRect();
        const x = event.detail ? event.clientX - rect.left : rect.width / 2;
        const y = event.detail ? event.clientY - rect.top : rect.height / 2;
        const ripple = link.querySelector(".ripple")!;
        ripple.animate([
          { transform: "translate("+x+"px,"+y+"px) scale(0)", opacity: 0.7 },
          { transform: "translate("+x+"px,"+y+"px) scale(4)", opacity: 0 }
        ], 600);
      }}>
      <span className="metal-rim" ref={rim} aria-hidden="true"/>
      <span className="metal-face">{children}{!iconOnly && <span>{label}</span>}</span>
      <span className="ripple" aria-hidden="true"/>
    </a>
  );
}
