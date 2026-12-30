import type { MouseEvent } from "react"
import { SiteBackground, SiteFooter, SiteNav } from "@/components/site-layout"
import { useContactPopup } from "@/lib/contact-popup"
import { sectionHref } from "@/lib/sites"

/** The site's background, navbar and footer around a guide. */
export default function GuideApp({ words }: { words: string }) {
  const openContact = useContactPopup()

  // Without scripts these links still lead to "How we work".
  const onClick = (e: MouseEvent) => {
    if (!(e.target as Element).closest("[data-book]")) return
    e.preventDefault()
    openContact()
  }

  return (
    <div className="relative min-h-svh bg-[#050505] text-white">
      <SiteBackground />
      <SiteNav onSection={(id) => window.location.assign(sectionHref(id))} />
      <main className="relative z-10">
        <article className="guide" onClick={onClick} dangerouslySetInnerHTML={{ __html: words }} />
      </main>
      <SiteFooter />
    </div>
  )
}
