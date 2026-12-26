import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { GET, POST } from '../api/bookings.js'
import { bookingStore } from './booking-store.js'
import { possibleSlots } from './schedule.js'

let folder
before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'bookings-'))
  process.env.BOOKINGS_FOLDER = folder
})
after(() => rm(folder, { recursive: true, force: true }))

const post = (body, type = 'application/json') =>
  POST(new Request('http://localhost/api/bookings', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) }))
const open = async () => (await (await GET()).json()).slots
const person = (n) => ({ name: `Test ${n}`, phone: `+91 90000 0000${n}` })

test('opens 10:00 to 17:30 India time, with notice, never on Sunday', () => {
  // Saturday 26 December 2026, 14:10 in India.
  const slots = possibleSlots(new Date('2026-12-26T08:40:00Z'))
  assert.equal(slots[0], '2026-12-26T11:00:00.000Z')
  assert.equal(slots.filter((s) => s.startsWith('2026-12-27')).length, 0)
  const monday = slots.filter((s) => s.startsWith('2026-12-28'))
  assert.equal(monday.length, 16)
  assert.equal(monday[0], '2026-12-28T04:30:00.000Z')
  assert.equal(monday.at(-1), '2026-12-28T12:00:00.000Z')
})

test('a booked time disappears and reopens when cancelled', async () => {
  const [start] = await open()
  assert.equal((await post({ ...person(1), start })).status, 201)
  assert.ok(!(await open()).includes(start))
  await bookingStore().cancel(await bookingStore().read(start))
  assert.ok((await open()).includes(start))
})

test('ten people racing for one time: exactly one gets it', async () => {
  const start = (await open())[1]
  const results = await Promise.all(Array.from({ length: 10 }, (_, n) => post({ ...person(n), start })))
  assert.deepEqual(results.map((r) => r.status).sort(), [201, ...Array(9).fill(409)])
})

test('one number can hold two calls, not three', async () => {
  const slots = (await open()).slice(5, 8)
  const statuses = []
  for (const start of slots) statuses.push((await post({ name: 'Same', phone: '+91 98888 88888', start })).status)
  assert.deepEqual(statuses, [201, 201, 429])
})

test('refuses bad details', async () => {
  const start = (await open())[9]
  assert.equal((await post({ ...person(1), start, name: ' ' })).status, 400)
  assert.equal((await post({ ...person(1), start, phone: 'call me' })).status, 400)
  assert.equal((await post({ ...person(1), start, website: 'spam' })).status, 400)
  assert.equal((await post({ ...person(1), start, note: 'x'.repeat(501) })).status, 400)
  assert.equal((await post({ ...person(1), start, note: 'x'.repeat(5000) })).status, 413)
  assert.equal((await post({ ...person(1), start: '2020-01-01T00:00:00.000Z' })).status, 409)
  assert.equal((await post({ ...person(1), start: '../../x' })).status, 409)
  assert.equal((await post({ ...person(1), start }, 'text/plain')).status, 415)
  assert.equal((await post(null)).status, 400)
  assert.ok((await open()).includes(start))
})

test('reports an error instead of losing bookings when storage is missing', async () => {
  delete process.env.BOOKINGS_FOLDER
  try { assert.equal((await GET()).status, 503) } finally { process.env.BOOKINGS_FOLDER = folder }
})
