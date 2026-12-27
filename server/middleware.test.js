import assert from 'node:assert/strict'
import { test } from 'node:test'
import middleware from '../middleware.js'

const opens = (host) => middleware(new Request(`https://${host}/`, { headers: { host } })).headers.get('x-middleware-rewrite')

test('seai.store opens the products, every other address the company site', () => {
  assert.equal(new URL(opens('seai.store')).pathname, '/store.html')
  for (const host of ['seai.world', 'www.seai.world', 'blue-landing-six.vercel.app', 'seai.store.example.com']) assert.equal(opens(host), null, host)
})
