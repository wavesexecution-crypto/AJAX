import { randomUUID } from 'node:crypto'
import { bookingStore } from '../server/booking-store.js'
import { possibleSlots } from '../server/schedule.js'

const MAX_BODY = 4000
const MAX_CALLS_PER_PHONE = 2

const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const text = (value) => (typeof value === 'string' ? value.trim() : '')

function failure(error) {
  console.error('Bookings:', error)
  return reply({ error: 'Booking isn’t working right now.' }, 503)
}

/** The times still open. Says nothing about who booked the others. */
export async function GET() {
  try {
    const booked = new Set(await bookingStore().bookedStarts())
    return reply({ slots: possibleSlots().filter((start) => !booked.has(start)) })
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request) {
  // Browsers refuse to send JSON here from other websites without permission.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'Send JSON.' }, 415)
  let input
  try {
    const body = await request.text()
    if (body.length > MAX_BODY) return reply({ error: 'That’s too long.' }, 413)
    input = JSON.parse(body)
  } catch {
    return reply({ error: 'That booking couldn’t be read.' }, 400)
  }

  // A hidden field people never see; only bots fill it in.
  if (text(input?.website)) return reply({ error: 'That booking couldn’t be accepted.' }, 400)

  const name = text(input?.name)
  const phone = text(input?.phone)
  const note = text(input?.note)
  const digits = phone.replace(/\D/g, '')
  if (!name || name.length > 80) return reply({ error: 'Enter your name.', field: 'name' }, 400)
  if (!/^[+\d][\d\s().-]*$/.test(phone) || digits.length < 8 || digits.length > 15) {
    return reply({ error: 'Enter a phone number we can call, with its country code.', field: 'phone' }, 400)
  }
  if (note.length > 500) return reply({ error: 'Keep the note under 500 characters.', field: 'note' }, 400)
  if (!possibleSlots().includes(input.start)) return reply({ error: 'That time is no longer open. Pick another.', field: 'start' }, 409)

  try {
    const store = bookingStore()
    const now = new Date().toISOString()
    const upcoming = (await store.bookedStarts()).filter((start) => start > now)
    const existing = await Promise.all(upcoming.map((start) => store.read(start)))
    if (existing.filter((item) => item?.phone.replace(/\D/g, '') === digits).length >= MAX_CALLS_PER_PHONE) {
      return reply({ error: 'This number already has two calls booked.', field: 'phone' }, 429)
    }
    const saved = await store.add({ id: randomUUID(), start: input.start, name, phone, note, bookedAt: now })
    if (!saved) return reply({ error: 'Someone just took that time. Pick another.', field: 'start' }, 409)
    return reply({ start: input.start }, 201)
  } catch (error) {
    return failure(error)
  }
}
