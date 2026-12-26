import { useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { dayKey, formatDay, formatTime, groupByDay } from "@/lib/bookings"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"

/** A month of days, then the open times on the chosen day. Needs at least one slot. */
export function BookingCalendar({ slots, onPick }: { slots: string[]; onPick: (slot: string) => void }) {
  const days = groupByDay(slots)
  const first = new Date(slots[0])
  const last = new Date(slots[slots.length - 1])
  const [picked, setPicked] = useState(() => dayKey(first))
  // The chosen day can fill up while the popup is open.
  const selected = days.has(picked) ? picked : dayKey(first)
  const [month, setMonth] = useState(() => new Date(first.getFullYear(), first.getMonth(), 1))

  const year = month.getFullYear()
  const index = month.getMonth()
  const blanks = (month.getDay() + 6) % 7
  const length = new Date(year, index + 1, 0).getDate()
  const hasPrevious = month > first
  const hasNext = new Date(year, index + 1, 1) <= last
  const times = days.get(selected) ?? []
  const selectedDate = new Date(times[0])

  const arrow = cn("grid size-11 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-25", FOCUS)

  return (
    <div className="grid gap-8 sm:grid-cols-[1fr_200px] sm:gap-10">
      <div>
        <div className="flex items-center justify-between">
          <h3 aria-live="polite" className="text-[18px] text-white">
            {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
          </h3>
          <div className="flex">
            <button type="button" aria-label="Previous month" className={arrow} disabled={!hasPrevious} onClick={() => setMonth(new Date(year, index - 1, 1))}>
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" aria-label="Next month" className={arrow} disabled={!hasNext} onClick={() => setMonth(new Date(year, index + 1, 1))}>
              <ChevronRight className="size-5" />
            </button>
          </div>
        </div>
        <div aria-hidden="true" className="mt-3 grid grid-cols-7 text-center text-[13px] text-white/60">
          {WEEKDAYS.map((name) => <span key={name} className="py-2">{name}</span>)}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length }, (_, i) => {
            const date = new Date(year, index, i + 1)
            const key = dayKey(date)
            const open = days.has(key)
            return (
              <button
                key={key}
                type="button"
                disabled={!open}
                aria-label={formatDay(date)}
                aria-pressed={key === selected}
                onClick={() => setPicked(key)}
                style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                className={cn(
                  "mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-full text-[15px] tabular-nums transition-colors",
                  FOCUS,
                  !open && "text-white/25",
                  open && key !== selected && "text-white hover:bg-white/15",
                  key === selected && "bg-white font-medium text-black",
                )}
              >
                {i + 1}
              </button>
            )
          })}
          {/* Empty days keep every month six rows tall, so the popup never jumps. */}
          {Array.from({ length: 42 - blanks - length }, (_, i) => <span key={`rest-${i}`} aria-hidden="true" className="mx-auto aspect-square w-full max-w-11" />)}
        </div>
      </div>

      <div>
        <h3 aria-live="polite" className="flex min-h-11 items-center text-[16px] text-white">{formatDay(selectedDate)}</h3>
        <div className="mt-3 grid grid-cols-3 gap-2 [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin] sm:max-h-[300px] sm:grid-cols-1 sm:overflow-y-auto sm:p-1 sm:pr-3">
          {times.map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => onPick(slot)}
              className={cn("h-11 shrink-0 rounded-full border border-white/25 text-[15px] tabular-nums text-white transition-colors hover:border-white hover:bg-white hover:text-black", FOCUS)}
            >
              {formatTime(slot)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
