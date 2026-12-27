/** Which AI service answers. Both can be changed in the site's settings without touching the code. */
const API_URL = 'https://integrate.api.nvidia.com/v1'
const MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b'

/** One reply from the AI service. `options` adds to the request, such as tools or a length limit. */
export async function askModel(messages, { timeout = 25_000, ...options } = {}) {
  const key = process.env.IRIS_API_KEY
  const url = process.env.IRIS_API_URL || API_URL
  if (!key) throw new Error('Iris is not connected to a model')
  const response = await fetch(`${url}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({
      model: process.env.IRIS_MODEL || MODEL,
      messages,
      max_tokens: 400,
      temperature: 0.3,
      // NVIDIA's switch for answering straight away instead of thinking at length first.
      ...(new URL(url).hostname.endsWith('.nvidia.com') && { chat_template_kwargs: { enable_thinking: false } }),
      ...options,
    }),
  })
  if (!response.ok) throw new Error(`Model replied ${response.status}: ${(await response.text()).slice(0, 300)}`)
  const message = (await response.json()).choices?.[0]?.message
  if (!message) throw new Error('Model sent no message')
  return message
}
