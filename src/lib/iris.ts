export interface ChatMessage {
  id: number
  role: "user" | "assistant"
  text: string
  /** Open call times to offer under the message. */
  slots?: string[]
}

/** How much of the conversation Iris is reminded of with each message. */
const HISTORY = 12

export async function askIris(messages: ChatMessage[]): Promise<{ text: string; slots: string[] }> {
  const response = await fetch("/api/iris", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.slice(-HISTORY).map(({ role, text }) => ({ role, text })),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  })
  const body = await response.json()
  if (!response.ok) throw new IrisError(body.error)
  return body
}

/** A refusal whose message can be shown to the visitor. */
export class IrisError extends Error {}
