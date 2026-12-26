import { createHash, timingSafeEqual } from 'node:crypto'
import { bookingStore } from '../server/booking-store.js'

/** How long before the call the phone should buzz. */
const MINUTES_BEFORE = 10

const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const digest = (value) => createHash('sha256').update(value).digest()

/**
 * Upcoming calls for the Shortcut on Amey's iPhone, which adds each one to
 * Reminders. Titles are unique per call so the Shortcut can skip those it
 * already added. Needs the private key: these are customers' details.
 */
export async function GET(request) {
  const key = process.env.REMINDERS_KEY
  if (!key || key.length < 24) return reply({ error: 'Reminders are not set up.' }, 503)
  if (!timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${key}`))) {
    return reply({ error: 'Wrong key.' }, 401)
  }
  try {
    const store = bookingStore()
    const now = new Date().toISOString()
    const starts = (await store.bookedStarts()).filter((start) => start > now).sort()
    const bookings = (await Promise.all(starts.map((start) => store.read(start)))).filter(Boolean)
    return reply({
      calls: bookings.map((booking) => {
        const start = new Date(booking.start)
        const when = start.toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
        return {
          title: `Call ${booking.name}, ${when}`,
          remindAt: new Date(start.getTime() - MINUTES_BEFORE * 60_000).toISOString().replace('.000Z', 'Z'),
          notes: [booking.phone, booking.note].filter(Boolean).join('\n'),
        }
      }),
    })
  } catch (error) {
    console.error('Reminders:', error)
    return reply({ error: 'Bookings couldn’t be read.' }, 503)
  }
}
