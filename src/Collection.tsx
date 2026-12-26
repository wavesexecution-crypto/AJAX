import { Heart } from "lucide-react";
import Velaris from "./components/ui/velaris";
import {useEffect, useRef, useState} from "react";
import products from "./products.json";
import "./collection.css";

type Product = typeof products[number];
const slug = (p:Product) => "#collection/" + p.name.toLowerCase().replaceAll(" ","-");
const photo = (id:number) => "/stock/"+id+".webp";

function Gallery({product}: {product:Product}) {
  const [index,set] = useState(0);
  const [playing,play] = useState(false);
  const start = useRef(0);
  const shots = product.photos;
  function move(delta:number) {
    play(false);
    set(i => (i+delta+shots.length)%shots.length);
  }
  useEffect(()=>{
    if (!playing) return;
    const timer = window.setInterval(()=>set(i=>(i+1)%shots.length),1450);
    return ()=>clearInterval(timer);
  },[playing,shots.length]);
  return <div className="gallery" onKeyDown={e=>{
    if(e.key==="ArrowRight") move(1);
    if(e.key==="ArrowLeft") move(-1);
  }}>
    <div className="angles" onPointerDown={e=>{
      start.current=e.clientX;
      e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerUp={e=>{
      const dx=e.clientX-start.current;
      if(Math.abs(dx)>28) move(dx<0?1:-1);
    }}>
      {shots.map((id,i)=><img key={id} draggable={false} src={photo(id)} alt={product.name+" view "+(i+1)} aria-hidden={i!==index} className={i===index?"shown":""}/>)}
    </div>
    <div className="thumbs">
      <button aria-label="Previous photo" onClick={()=>move(-1)}>←</button>
      {shots.map((id,i)=><button key={id} aria-pressed={i===index} onClick={()=>{play(false);set(i)}}><img src={photo(id)} alt={"View "+(i+1)}/></button>)}
      <button aria-label="Next photo" onClick={()=>move(1)}>→</button>
    </div>
    <button className="play" onClick={()=>play(!playing)}>{playing?"Ⅱ  Pause":"▷  Play angles"}</button>
  </div>
}

function useList(key:string) {
  const [list,update] = useState<string[]>(()=>JSON.parse(localStorage.getItem(key) || "[]"));
  useEffect(()=>localStorage.setItem(key,JSON.stringify(list)),[key,list]);
  return {list,toggle:(name:string)=>update(old=>old.includes(name)?old.filter(x=>x!==name):[...old,name])};
}

function CollectionBack() {
  return (
    <a className="collection-back" href="#collection" aria-label="Back to collection">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12H4m7-7-7 7 7 7"/>
      </svg>
      Collection
    </a>
  );
}

export default function Collection() {
  const [hash,setHash] = useState(location.hash);
  const [search,query] = useState("");
  const saved=useList("darling.saved");
  const bag=useList("darling.bag");
  const dialog=useRef<HTMLDialogElement>(null);
  const scroll=useRef(0);
  const item=products.find(p=>slug(p)===hash);
  const open=hash.startsWith("#collection");
  const view=hash==="#collection/bag"?"Cart":hash==="#collection/saved"?"Wishlist":"Collection";
  const list=products.filter(p=>view==="Cart"?bag.list.includes(p.name):view==="Wishlist"?saved.list.includes(p.name):p.name.toLowerCase().includes(search.trim().toLowerCase()));
  useEffect(()=>{
    const change = () => {
      if (["#home", "#cyclops", "#stardust", "#cloud-nine"].includes(location.hash)) {
        history.replaceState(history.state, "", location.href.split("#")[0]);
      }
      setHash(location.hash);
    };
    change();
    window.addEventListener("hashchange",change);
    return ()=>window.removeEventListener("hashchange",change);
  },[]);
  useEffect(()=>{
    const el=dialog.current!;
    if(open) {
      if (!el.open) {
        el.showModal();
        el.focus({preventScroll: true});
      }
      el.scrollTop=hash==="#collection"?scroll.current:0;
    } else el.close();
  },[open,hash]);
  const close = () => {
    history.pushState(null, "", location.href.split("#")[0]);
    setHash("");
  };
  return <>
    <dialog className="catalog" ref={dialog} aria-label="Darling collection" onCancel={e=>{e.preventDefault();close()}}>
      {open && <>
        {view==="Collection" && (
          <div className="collection-motion" aria-hidden="true">
            <Velaris height="100%" speed={2.4} grain={0.18} />
          </div>
        )}
        <header className="shop-bar">
          <a href="#collection" className="shop-logo" onClick={() => {
            query("");
            scroll.current = 0;
            dialog.current!.scrollTop = 0;
          }}>
            <picture>
              <source media="(max-width: 480px)" srcSet="/assets/darling-flame.webp"/>
              <img src="/assets/darling-chrome.webp" alt="Darling"/>
            </picture>
          </a>
          <a href="#collection/saved" aria-current={view === "Wishlist" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21 3.6 12.7C-2 6.6 6.4 -1 12 5.6 17.6 -1 26 6.6 20.4 12.7Z"/>
            </svg>
            <span>Wishlist</span>
            <b>{saved.list.length}</b>
          </a>
          <a href="#collection/bag" aria-current={view === "Cart" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8h16l1 13H3L4 8Zm4 1V6a4 4 0 0 1 8 0v3"/>
            </svg>
            <span>Cart</span>
            <b>{bag.list.length}</b>
          </a>
          <button aria-label="Close collection" onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </header>
        {item ? <div className="product">
          <Gallery key={item.name} product={item}/>
          <div className="copy">
            <CollectionBack />
            <h1>{item.name}</h1>
            <p>{item.description}</p>
            <button disabled={item.sold} className="buy" onClick={()=>bag.toggle(item.name)}>{item.sold?"Out of stock":bag.list.includes(item.name)?"Remove from cart":"Add to cart"}</button>
            <button className="wishlist-toggle" aria-pressed={saved.list.includes(item.name)}
              onClick={()=>saved.toggle(item.name)}>
              <Heart size={19} strokeWidth={1.7} aria-hidden="true" />
              {saved.list.includes(item.name) ? "Saved to wishlist" : "Save to wishlist"}
            </button>
          </div>
        </div> : <div className="listing">
          <div className="heading">
            <div className="collection-title">
              <h1>{view}</h1>
              <span role="status">{list.length} {list.length === 1 ? "lighter" : "lighters"}</span>
            </div>
            {view === "Collection" ? (
              <label className="collection-search">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="7.5"/>
                  <path d="m16 16 5 5"/>
                </svg>
                <input type="search" aria-label="Search collection" placeholder="Search by name" value={search}
                  onChange={event => {
                    query(event.target.value);
                    scroll.current = 0;
                  }}
                />
              </label>
            ) : <CollectionBack />}
          </div>
          {!list.length && <p>{view==="Collection"?"No matches. Try another name.":"Nothing here yet."}</p>}
          <div className="cards">
            {list.map(product => (
              <div className="card-slot" key={product.name}>
                <ProductCard
                  product={product}
                  saved={saved.list.includes(product.name)}
                  onSave={() => saved.toggle(product.name)}
                  onRemove={view === "Cart" ? () => bag.toggle(product.name) : undefined}
                  onOpen={() => {
                    if (view === "Collection") scroll.current = dialog.current!.scrollTop;
                  }}
                />
              </div>
            ))}
          </div>
        </div>}
      </>}
    </dialog>
  </>
}



type CardProps = {
  product: Product;
  saved: boolean;
  onSave: () => void;
  onOpen: () => void;
  onRemove?: () => void;
};

function ProductCard({product, saved, onSave, onOpen, onRemove}: CardProps) {
  const [angle, setAngle] = useState(0);
  const {name, photos, sold} = product;

  return (
    <article className="stock-card">
      <a href={slug(product)} onClick={onOpen}
        onPointerMove={event => {
          if (event.pointerType !== "mouse") return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const position = (event.clientX - bounds.left) / bounds.width;
          setAngle(Math.max(0, Math.min(photos.length - 1, Math.floor(position * photos.length))));
        }}
        onPointerLeave={() => setAngle(0)}
      >
        <div className="stock-image">
          <img loading="lazy" src={photo(photos[0])} alt="" hidden={angle > 0}/>
          {angle > 0 && <img key={angle} src={photo(photos[angle])} alt=""/>}
        </div>
        <h2>{name}</h2>
        <div className="stock-footer">
          {sold ? <span>Out of stock</span> :
            <div className="angle-track" aria-label={photos.length+" photos"}>
              {photos.map((id,i) => <i key={id} className={i===angle?"current":""}/>)}
            </div>}
        </div>
      </a>
      <button className="heart" aria-label={"Save "+name} aria-pressed={saved} onClick={onSave}>
        <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill={saved?"currentColor":"none"} aria-hidden="true">
          <path d="M12 21 3.6 12.7C-2 6.6 6.4 -1 12 5.6 17.6 -1 26 6.6 20.4 12.7Z"/>
        </svg>
      </button>
      {onRemove && <button className="remove-item" onClick={onRemove}>Remove</button>}
    </article>
  );
}



