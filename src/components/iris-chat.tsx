import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { ArrowUp, ImagePlus, MessageCircle, X } from "lucide-react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { formatDay, formatTime } from "@/lib/bookings"
import { useBookSlot, useContactPopup } from "@/lib/contact-popup"
import { askIris, IrisError, preparePicture, type ChatMessage } from "@/lib/iris"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
const ICON_BUTTON = cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-40", FOCUS)
const STARTERS = ["What does Seai do?", "How do payments work?", "When can we talk?"]
/** Times shown in the chat; the rest are one tap away in the calendar. */
const MAX_TIMES = 6

/** Iris, the support assistant: a button in the corner that opens a chat. */
export function IrisChat() {
  const [open, setOpen] = useState(false)
  // Kept here so closing the chat doesn't lose the conversation.
  const [messages, setMessages] = useState<ChatMessage[]>([])

  // The button stays on the page so focus has somewhere to return to.
  return (
    <div className="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6">
      <LiquidMetalBorder className="rounded-full" thickness={2}>
        <button type="button" onClick={() => setOpen(true)} className={cn("flex h-12 cursor-pointer items-center gap-2 rounded-full bg-[#0a0a0a] px-5 text-[15px] text-white transition-colors hover:bg-[#1c1c1c]", FOCUS)}>
          <MessageCircle className="size-5" />
          Ask Iris
        </button>
      </LiquidMetalBorder>
      {open && <ChatWindow messages={messages} setMessages={setMessages} onClose={() => setOpen(false)} />}
    </div>
  )
}

interface ChatWindowProps {
  messages: ChatMessage[]
  setMessages: (update: (current: ChatMessage[]) => ChatMessage[]) => void
  onClose: () => void
}

function ChatWindow({ messages, setMessages, onClose }: ChatWindowProps) {
  const openCalendar = useContactPopup()
  const bookSlot = useBookSlot()
  const [draft, setDraft] = useState("")
  const [picture, setPicture] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // A native modal, like the booking popup: the page behind can't be used,
  // and picking a time opens the booking popup on top of the chat.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    return () => {
      document.documentElement.style.overflow = previousOverflow
      dialog.close()
    }
  }, [])

  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    const list = listRef.current
    list?.scrollTo({ top: list.scrollHeight })
  }, [messages, waiting, error])

  const send = async (text: string, image: string | null) => {
    if (waiting || (!text && !image)) return
    const message: ChatMessage = { id: Date.now(), role: "user", text, image: image ?? undefined }
    setMessages((current) => [...current, message])
    setDraft("")
    setPicture(null)
    setError(null)
    setWaiting(true)
    try {
      const answer = await askIris([...messages, message])
      setMessages((current) => [...current, { id: Date.now(), role: "assistant", ...answer }])
    } catch (reason) {
      // Hand the message back so it can be sent again.
      setMessages((current) => current.filter((item) => item !== message))
      setDraft(text)
      setPicture(image)
      setError(reason instanceof IrisError ? reason.message : "That didn’t send. Check your connection and try again.")
    } finally {
      setWaiting(false)
    }
  }

  const attach = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      setPicture(await preparePicture(file))
    } catch {
      setError("That file didn’t open as a picture. Try a JPG or PNG.")
    }
    inputRef.current?.focus()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Chat with Iris"
      className="mx-auto mb-3 mt-auto max-h-none w-[calc(100%-1.5rem)] max-w-none bg-transparent p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-sm sm:mb-6 sm:mr-6 sm:w-[400px]"
      onCancel={(e) => {
        // Closing the picture chooser also sends a cancel event through here.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <LiquidMetalBorder className="rounded-[28px]" thickness={2}>
        <div className="flex h-[min(620px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-[28px] bg-[#0a0a0a]">
          <header className="flex items-center justify-between py-3 pl-6 pr-3">
            <h2 className="text-[24px] font-serif font-light tracking-tight">Iris</h2>
            <button type="button" aria-label="Close chat" className={ICON_BUTTON} onClick={onClose}><X className="size-5" /></button>
          </header>

          <div ref={listRef} role="log" aria-live="polite" className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-3 text-[16px] leading-relaxed [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin]">
            <p className="text-white/85">Hi, I’m Iris, Seai’s AI assistant. Ask me about our work, send a picture of a system that slows you down, or find a time to talk.</p>
            {messages.length === 0 && !waiting && (
              <div className="flex flex-col items-start gap-2">
                {STARTERS.map((question) => (
                  <button key={question} type="button" onClick={() => send(question, null)} className={cn("h-11 cursor-pointer rounded-full border border-white/25 px-4 text-[15px] transition-colors hover:border-white hover:bg-white hover:text-black", FOCUS)}>
                    {question}
                  </button>
                ))}
              </div>
            )}
            {messages.map((message) => (
              <div key={message.id} className={message.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-[20px] bg-white px-4 py-2.5 text-black" : "text-white/85"}>
                {message.image && <img src={message.image} alt="Picture you sent" className="mb-1 max-h-48 rounded-xl" />}
                {message.text && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>}
                {!!message.slots?.length && (
                  <div className="mt-3">
                    <p className="text-[14px] text-white/60">{formatDay(new Date(message.slots[0]))}, in your time zone</p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {message.slots.slice(0, MAX_TIMES).map((slot) => (
                        <button key={slot} type="button" onClick={() => bookSlot(slot)} className={cn("h-11 cursor-pointer rounded-full border border-white/25 text-[14px] tabular-nums text-white transition-colors hover:border-white hover:bg-white hover:text-black", FOCUS)}>
                          {formatTime(slot)}
                        </button>
                      ))}
                    </div>
                    <button type="button" onClick={openCalendar} className={cn("mt-1 h-11 cursor-pointer text-[15px] underline decoration-white/40 underline-offset-4 hover:decoration-white", FOCUS)}>
                      See all times
                    </button>
                  </div>
                )}
              </div>
            ))}
            {waiting && <p className="text-white/60 motion-safe:animate-pulse">Iris is typing…</p>}
            {error && <p role="alert" className="rounded-2xl border border-white/25 px-4 py-3">{error}</p>}
          </div>

          <form className="px-4 pb-3 pt-2" onSubmit={(e: FormEvent) => { e.preventDefault(); send(draft.trim(), picture) }}>
            {picture && (
              <div className="mb-2 flex items-center gap-2 pl-2">
                <img src={picture} alt="Picture ready to send" className="size-14 rounded-xl object-cover" />
                <button type="button" className={cn("h-11 cursor-pointer px-2 text-[14px] text-white/70 hover:text-white", FOCUS)} onClick={() => setPicture(null)}>Remove</button>
              </div>
            )}
            <div className="flex items-center gap-1 rounded-full border border-white/25 p-1 transition-colors focus-within:border-white">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { attach(e.target.files?.[0]); e.target.value = "" }} />
              <button type="button" aria-label="Add a picture" className={ICON_BUTTON} disabled={waiting} onClick={() => fileRef.current?.click()}><ImagePlus className="size-5" /></button>
              <input ref={inputRef} aria-label="Message Iris" placeholder="Ask a question" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1500} className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-white/50" />
              <button type="submit" aria-label="Send" disabled={waiting || (!draft.trim() && !picture)} className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-white text-black transition-colors hover:bg-white/85 disabled:bg-white/20 disabled:text-white/50", FOCUS)}><ArrowUp className="size-5" /></button>
            </div>
            <p className="mt-2 text-center text-[12px] leading-snug text-white/60">Iris can be wrong. An outside AI service reads this chat, so leave out private details.</p>
          </form>
        </div>
      </LiquidMetalBorder>
    </dialog>
  )
}
