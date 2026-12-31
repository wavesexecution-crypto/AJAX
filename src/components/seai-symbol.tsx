/** The Seai symbol as line art, drawn bold enough to read at a few pixels tall. */
export function SeaiSymbol({ className }: { className?: string }) {
  return (
    <svg viewBox="340 135 570 815" fill="none" stroke="currentColor" strokeWidth={24} className={className} aria-hidden="true">
      <path d="M543 332 627 155 711 332M510 333H578M676 333H744" />
      <path d="M458 274C425 270 425 205 487 205 530 205 553 240 568 275L895 930H359L686 275C701 240 724 205 767 205 829 205 829 270 796 274" />
      <path d="M452 417 895 930M802 417 359 930" />
    </svg>
  )
}
