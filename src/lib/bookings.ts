/** A refused booking. `field` says which part of the form to fix. */
export class BookingError extends Error {
  field?: string
  constructor(message: string, field?: string) {
    super(message)
    this.field = field
  }
}

export interface BookingDetails {
  start: string
  name: string
  phone: string
  note: string
  website: string
}

async function request(init?: RequestInit) {
  const response = await fetch("/api/bookings", init)
  const body = await response.json()
  if (!response.ok) throw new BookingError(body.error, body.field)
  return body
}

export async function fetchOpenSlots(): Promise<string[]> {
  return (await request()).slots
}

export async function bookCall(details: BookingDetails): Promise<void> {
  await request({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  })
}

const pad = (n: number) => String(n).padStart(2, "0")

/** Calendar day in the visitor's own time zone, e.g. "2026-12-28". */
export function dayKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function groupByDay(slots: string[]) {
  const days = new Map<string, string[]>()
  for (const slot of slots) {
    const key = dayKey(new Date(slot))
    days.set(key, [...(days.get(key) ?? []), slot])
  }
  return days
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })

export const formatDay = (date: Date) =>
  date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
