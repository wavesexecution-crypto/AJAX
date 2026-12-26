import { useEffect, useRef } from "react";

const VIDEOS = [
  { src: "/assets/v/b-silk.webm", x: 25, width: "12.93%" },
  { src: "/assets/v/c-silk.webm", x: 50, width: "12.93%" },
  { src: "/assets/v/d-silk.webm", x: 75, width: "11.64%" },
];

export default function TiltedGridHeroDemo() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const videos = Array.from(container.current!.querySelectorAll("video"));
    const start = () => {
      if (videos.some(video => video.readyState < 3 && !video.error)) return;
      for (const video of videos) {
        if (video.paused && !video.error) void video.play().catch(() => {});
      }
    };
    for (const video of videos) {
      video.addEventListener("canplay", start);
      video.addEventListener("error", start);
    }
    start();
    // Correct small timing differences without jumping to another frame.
    const leader = videos[1];
    const sync = () => {
      const period = leader.duration;
      if (!Number.isFinite(period) || leader.paused) return;
      for (const video of videos) {
        if (video === leader || video.readyState < 2) continue;
        const offset = leader.currentTime - video.currentTime;
        const drift = offset - Math.round(offset / period) * period;
        const adjustment = Math.abs(drift) < 0.04 ? 0 : Math.max(-0.025, Math.min(0.025, drift / 4));
        if (video.playbackRate !== 1 + adjustment) video.playbackRate = 1 + adjustment;
      }
    };
    leader.addEventListener("timeupdate", sync);
    return () => {
      leader.removeEventListener("timeupdate", sync);
      for (const video of videos) {
        video.removeEventListener("canplay", start);
        video.removeEventListener("error", start);
        video.pause();
      }
    };
  }, []);

  return (
    <div ref={container} className="relative w-full h-screen overflow-hidden hero-container">
      {VIDEOS.map((v, i) => (
        <video
          key={v.src}
          src={v.src}
          loop
          muted
          playsInline
          preload="auto"
          className="absolute object-contain hero-video"
          data-index={i}
          style={{
            left: `${v.x}%`,
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: v.width,
            height: "auto",
          }}
        />
      ))}
    </div>
  );
}
