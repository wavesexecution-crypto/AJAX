import { useEffect, useRef, useState } from "react";
import Collection from "./Collection";
import products from "./products.json";

const designs = [
  { name: "Beast", hash: "cyclops", video: "b-silk", color: "#ffcf54" },
  { name: "Sacred", hash: "stardust", video: "c-silk", color: "#ffaaa5" },
  { name: "Clouds", hash: "cloud-nine", video: "d-silk", color: "#a3cff6" },
].map(design => ({
  ...design,
  product: products.find(product => product.name === design.name)!,
}));

function Arrow({back = false}: {back?: boolean}) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" style={{rotate: back ? "180deg" : undefined}} aria-hidden="true">
    <path d="M2 12h19m-8-8 8 8-8 8"/>
  </svg>;
}

function currentDesign() {
  return Math.max(0, designs.findIndex(d => location.hash === "#" + d.hash));
}

export default function App() {
  const [active, setActive] = useState(currentDesign);
  const [paused, setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const player = useRef<HTMLVideoElement>(null);
  const touch = useRef<number | null>(null);
  const {name, product, color} = designs[active];

  function select(index: number) {
    const next = (index + designs.length) % designs.length;
    setActive(next);
    history.replaceState(null, "", "#" + designs[next].hash);
  }

  useEffect(() => {
    const update = () => {
      if (!location.hash.startsWith("#collection")) setActive(currentDesign());
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (location.hash.startsWith("#collection")) return;
      if (event.key === "ArrowRight") select(active + 1);
      if (event.key === "ArrowLeft") select(active - 1);
    };
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [active]);

  return (
    <main className="showroom" style={{backgroundColor: color}}>
      <Collection />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id="silver" x1="0" y1="0" x2="0.2" y2="1">
            <stop stopColor="#161619"/>
            <stop offset=".32" stopColor="#fff"/>
            <stop offset=".52" stopColor="#39393d"/>
            <stop offset=".83" stopColor="#eee"/>
            <stop offset="1" stopColor="#27272a"/>
          </linearGradient>
          <filter id="polish" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="relief"/>
            <feSpecularLighting in="relief" surfaceScale="10" specularConstant="1.4" specularExponent="14" lightingColor="white" result="shine">
              <feDistantLight azimuth="235" elevation="43"/>
            </feSpecularLighting>
            <feComposite in="shine" in2="SourceAlpha" operator="in" result="edge"/>
            <feComposite in="edge" in2="SourceGraphic" operator="atop"/>
          </filter>
        </defs>
      </svg>
      <header className="home-bar">
        <a href="#home"><img src="/assets/darling-chrome.webp" alt="Darling"/></a>
        <nav aria-label="Shop">
          <a href="#collection" className="collection-word"><span>Collection</span></a>
          <a href="#collection/saved" aria-label="Wishlist">
            <svg viewBox="0 0 24 24"><path d="M12 21 3.6 12.7C-2 6.6 6.4 -1 12 5.6 17.6 -1 26 6.6 20.4 12.7Z"/></svg>
          </a>
          <a href="#collection/bag" aria-label="Bag">
            <svg viewBox="0 0 24 24"><path d="M4 8h16l1 13H3L4 8Zm4 1V6a4 4 0 0 1 8 0v3"/></svg>
          </a>
        </nav>
      </header>
      <div className="feature" onTouchStart={e => {touch.current=e.touches[0].clientX}}
        onTouchEnd={e => {
          if (touch.current === null) return;
          const distance = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(distance) > 48) select(active - Math.sign(distance));
          touch.current = null;
        }}>
        <div className="feature-copy" aria-live="polite">
          <h1 key={name}><span>{name}</span></h1>
          <p>{product.description}</p>
          <a href={"#collection/"+name.toLowerCase()}>View product <Arrow/></a>
        </div>
        <div className="turntable">
          <div className="orbit" aria-hidden="true"/>
          <video ref={player} key={name} src={"/assets/v/"+designs[active].video+".webm"}
            muted playsInline loop autoPlay={!paused} aria-label={name+" rotating lighter"}/>
          <button className="rotation" aria-label={paused?"Play rotation":"Pause rotation"}
            onClick={() => {
              const video = player.current;
              if (!video) return;
              if (paused) void video.play();
              else video.pause();
              setPaused(!paused);
            }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={paused?"M4 2l10 6-10 6Z":"M3 2h3v12H3zM10 2h3v12h-3z"}/>
            </svg>
          </button>
        </div>
      </div>
      <footer className="switcher">
        <div className="choices">
          {designs.map((d,index) => (
            <button key={d.name} onClick={()=>select(index)} aria-pressed={active===index}>
              <img src={"/stock/"+d.product.photos[0]+".webp"} alt=""/>
              <span>{d.name}</span>
            </button>
          ))}
        </div>
        <div className="stepper">
          <button aria-label="Previous lighter" onClick={()=>select(active-1)}><Arrow back/></button>
          <span>0{active+1} / 03</span>
          <button aria-label="Next lighter" onClick={()=>select(active+1)}><Arrow/></button>
        </div>
      </footer>
    </main>
  );
}



