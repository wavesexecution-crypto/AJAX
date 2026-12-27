import { next, rewrite } from '@vercel/functions'

export const config = { matcher: '/' }

/** Both addresses reach this project; seai.store opens on the products page. */
export default function middleware(request) {
  const host = request.headers.get('host') ?? ''
  return /^(www\.)?seai\.store$/i.test(host) ? rewrite(new URL('/store.html', request.url)) : next()
}
