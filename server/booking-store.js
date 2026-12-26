import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import * as blob from '@vercel/blob'

/*
 * One private record per booked time, named after that time. A record can
 * only be created once, which is what stops two people booking one slot.
 */
const BOOKED = 'bookings/'
const CANCELLED = 'cancelled/'

const fileName = (start) => `${start.replaceAll(':', '-')}.json`
const startOf = (name) => path.posix.basename(name, '.json').replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:')

function blobStore() {
  const read = async (pathname) => {
    const found = await blob.get(pathname, { access: 'private', useCache: false })
    return found?.stream ? new Response(found.stream).json() : null
  }
  return {
    async bookedStarts() {
      const starts = []
      let cursor
      do {
        const page = await blob.list({ prefix: BOOKED, cursor })
        starts.push(...page.blobs.map((item) => startOf(item.pathname)))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return starts
    },
    read: (start) => read(BOOKED + fileName(start)),
    async add(booking) {
      const pathname = BOOKED + fileName(booking.start)
      try {
        await blob.put(pathname, JSON.stringify(booking), {
          access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json',
        })
        return true
      } catch (error) {
        // Either someone holds this time, or our own save landed and only the reply was lost.
        const existing = await read(pathname)
        if (!existing) throw error
        return existing.id === booking.id
      }
    },
    async cancel(booking) {
      await blob.put(`${CANCELLED}${booking.id}.json`, JSON.stringify(booking), {
        access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
      })
      await blob.del(BOOKED + fileName(booking.start))
    },
  }
}

/** Plain files on this computer, for trying the calendar without touching real bookings. */
function folderStore(folder) {
  const file = (start) => path.join(folder, BOOKED, fileName(start))
  return {
    async bookedStarts() {
      const names = await readdir(path.join(folder, BOOKED)).catch((error) => {
        if (error.code === 'ENOENT') return []
        throw error
      })
      return names.map(startOf)
    },
    async read(start) {
      return JSON.parse(await readFile(file(start), 'utf8'))
    },
    async add(booking) {
      await mkdir(path.join(folder, BOOKED), { recursive: true })
      try {
        await writeFile(file(booking.start), JSON.stringify(booking), { flag: 'wx' })
        return true
      } catch (error) {
        if (error.code === 'EEXIST') return false
        throw error
      }
    },
    async cancel(booking) {
      await mkdir(path.join(folder, CANCELLED), { recursive: true })
      await rename(file(booking.start), path.join(folder, CANCELLED, `${booking.id}.json`))
    },
  }
}

/** Real storage when it is connected. Never falls back quietly: a lost booking is worse than an error. */
export function bookingStore(env = process.env) {
  if (env.BOOKINGS_FOLDER) return folderStore(env.BOOKINGS_FOLDER)
  if (env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID) return blobStore()
  throw new Error('Booking storage is not connected')
}
