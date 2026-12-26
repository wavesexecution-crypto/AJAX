import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Heart, ShoppingCart } from "lucide-react";
import Collection from "./Collection";
import { LiquidMetalButton } from "./components/ui/liquid-metal-button";
import "./storefront.css";

function Storefront() {
  return (
    <>
      <header className="store-header">
        <picture>
          <source media="(max-width: 600px)" srcSet="/assets/darling-flame.webp" />
          <img className="brand" src="/assets/darling-chrome.webp" alt="Darling" />
        </picture>
        <nav aria-label="Shopping">
          <LiquidMetalButton label="Collection" href="#collection" />
          <LiquidMetalButton label="Cart" href="#collection/bag">
            <ShoppingCart size={17} aria-hidden="true" />
          </LiquidMetalButton>
          <LiquidMetalButton label="Wishlist" href="#collection/saved" iconOnly>
            <Heart size={20} aria-hidden="true" />
          </LiquidMetalButton>
        </nav>
        <a className="promo-strip" href="#collection" aria-label="Shop the Darling lighter collection">
          <span className="promo-track" aria-hidden="true">
            {Array.from({length: 8}, (_, i) => (
              <span key={i}>Darling Lighters <b>✦</b> Shop the collection <b>✦</b> Find your flame <b>✦</b></span>
            ))}
          </span>
        </a>
      </header>
      <Collection />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><Storefront /></StrictMode>,
);



