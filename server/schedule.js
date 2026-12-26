/** When calls can be booked. Change the working hours here. */
export const SCHEDULE = {
  /** Days open for calls: 0 is Sunday, 6 is Saturday. */
  days: [1, 2, 3, 4, 5, 6],
  /** Opening and closing time in India, in 24-hour form. */
  startHour: 10,
  endHour: 18,
  slotMinutes: 30,
  /** Shortest warning before a call, in hours. */
  noticeHours: 2,
  /** How many days ahead visitors can book. */
  daysAhead: 30,
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** India is always 5 hours 30 minutes ahead of UTC; it has no clock changes. */
const INDIA_OFFSET = 330 * MINUTE

/** Every bookable start time from `now`, as UTC ISO strings, ignoring existing bookings. */
export function possibleSlots(now = new Date()) {
  const earliest = now.getTime() + SCHEDULE.noticeHours * 60 * MINUTE
  const today = Math.floor((now.getTime() + INDIA_OFFSET) / DAY) * DAY
  const slots = []
  for (let day = 0; day <= SCHEDULE.daysAhead; day++) {
    const midnight = today + day * DAY
    if (!SCHEDULE.days.includes(new Date(midnight).getUTCDay())) continue
    for (let minute = SCHEDULE.startHour * 60; minute + SCHEDULE.slotMinutes <= SCHEDULE.endHour * 60; minute += SCHEDULE.slotMinutes) {
      const start = midnight + minute * MINUTE - INDIA_OFFSET
      if (start >= earliest) slots.push(new Date(start).toISOString())
    }
  }
  return slots
}
