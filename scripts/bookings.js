/*
 * See or cancel booked calls.
 *   npm run bookings                      upcoming calls
 *   npm run bookings -- all               past calls too
 *   npm run bookings -- cancel <id>       cancel one and reopen its time
 */
import { bookingStore } from '../server/booking-store.js'

const [command = 'upcoming', id] = process.argv.slice(2)
const store = bookingStore()
const starts = (await store.bookedStarts()).sort()
const now = new Date().toISOString()
const bookings = (await Promise.all(starts.map((start) => store.read(start)))).filter(Boolean)
const when = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' })

if (command === 'cancel') {
  const booking = bookings.find((item) => item.id === id)
  if (!booking) {
    console.error('No booking has that id.')
    process.exitCode = 1
  } else {
    await store.cancel(booking)
    console.log(`Cancelled ${booking.name}, ${when(booking.start)}. That time is open again.`)
  }
} else {
  const shown = command === 'all' ? bookings : bookings.filter((item) => item.start > now)
  console.log(`${shown.length} ${command === 'all' ? 'in total' : 'upcoming'}`)
  for (const item of shown) {
    console.log(`\n${when(item.start)} (India)\n  ${item.name}, ${item.phone}${item.note ? `\n  Note: ${JSON.stringify(item.note)}` : ''}\n  Booked ${when(item.bookedAt)}\n  id ${item.id}`)
  }
}
