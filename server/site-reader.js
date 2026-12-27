import { lookup } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

const MAX_BYTES = 1_500_000
const MAX_REDIRECTS = 3
const MAX_WORDS = 3500

/** Addresses that belong to private networks or to the machine itself. Visitors choose the link, so these must never be opened. */
const PRIVATE = new BlockList()
for (const [range, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) PRIVATE.addSubnet(range, bits, 'ipv4')

export function isPublicAddress(address) {
  const family = isIP(address)
  if (family === 4) return !PRIVATE.check(address, 'ipv4')
  // Only ordinary internet addresses (2000::/3), minus the ranges that can wrap a private IPv4 one.
  return family === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^(2002:|2001:0{0,4}:|2001:db8:)/i.test(address)
}

/** Checked at the moment of connecting, so a name can't change its address in between. */
function publicLookup(hostname, options, done) {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error)
    const open = addresses.filter(({ address }) => isPublicAddress(address))
    if (!open.length || open.length < addresses.length) return done(new Error('Not a public address'))
    if (options.all) done(null, open)
    else done(null, open[0].address, open[0].family)
  })
}

function open(url, signal) {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) throw new Error('Not an ordinary web address')
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.')) throw new Error('Not a public address')
  return new Promise((resolve, reject) => {
    (url.protocol === 'https:' ? https : http).get(url, {
      lookup: publicLookup,
      signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; SiteReader/1.0)', accept: 'text/html', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'en;q=0.9,*;q=0.5' },
    }, resolve).on('error', reject)
  })
}

async function readBody(response, signal) {
  const unpack = { gzip: createGunzip, br: createBrotliDecompress, deflate: createInflate }[response.headers['content-encoding']]
  const stream = unpack ? response.pipe(unpack()) : response
  const chunks = []
  let size = 0
  try {
    for await (const chunk of stream) {
      chunks.push(chunk)
      size += chunk.length
      if (size > MAX_BYTES || signal.aborted) break
    }
  } finally {
    response.destroy()
  }
  return Buffer.concat(chunks).toString('utf8')
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (text) => text.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (whole, decimal, hex, name) => {
  const code = decimal ? Number(decimal) : hex ? parseInt(hex, 16) : 0
  return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : ' ') : (ENTITIES[name?.toLowerCase()] ?? whole)
})
const tidy = (text) => decode(text).replace(/\s+/g, ' ').trim()

/** The words a person would read on the page, with its title and description first. */
export function wordsIn(html) {
  const title = html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? ''
  const about = (html.match(/<meta[^>]+>/gi) ?? [])
    .filter((tag) => /(name|property)=["']?(og:)?description/i.test(tag))
    .map((tag) => tag.match(/content=(["'])([\s\S]*?)\1/i)?.[2] ?? '')[0] ?? ''
  const body = html
    .replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
  return [title, about, body].map(tidy).filter(Boolean).join('\n').slice(0, MAX_WORDS)
}

/** The first web address in a sentence, or null. Email addresses don't count. */
export function findLink(text) {
  const match = text.match(/(?<![@\w.-])(?:https?:\/\/)?(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,24}(?![\w@])(?:\/[^\s<>"']*)?/i)?.[0].replace(/[.,;:!?)]+$/, '')
  if (!match) return null
  try {
    return new URL(/^https?:\/\//i.test(match) ? match : `https://${match}`)
  } catch {
    return null
  }
}

/** Reads a public web page. Returns null when it can't be opened or has nothing to read. */
export async function readSite(url, timeout = 7000) {
  const signal = AbortSignal.timeout(timeout)
  try {
    let at = url
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await open(at, signal)
      const next = response.headers.location
      if (response.statusCode >= 300 && response.statusCode < 400 && next) {
        response.destroy()
        at = new URL(next, at)
        continue
      }
      if (response.statusCode !== 200 || !/html/i.test(response.headers['content-type'] ?? '')) {
        response.destroy()
        return null
      }
      return wordsIn(await readBody(response, signal)) || null
    }
  } catch {
    // Wrong address, too slow, or not somewhere we may look.
  }
  return null
}
