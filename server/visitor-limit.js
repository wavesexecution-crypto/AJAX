/** Counts requests per visitor. Kept in each running copy of a service, so it slows abuse rather than sealing it off. */
export function visitorLimit({ requests, minutes }) {
  const recent = new Map()
  return (visitor) => {
    const since = Date.now() - minutes * 60_000
    for (const [key, times] of recent) if (times.at(-1) < since) recent.delete(key)
    const times = (recent.get(visitor) ?? []).filter((time) => time > since)
    if (times.length >= requests) return true
    recent.set(visitor, [...times, Date.now()])
    return false
  }
}
