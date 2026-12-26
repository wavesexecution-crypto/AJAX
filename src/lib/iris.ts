export interface ChatMessage {
  id: number
  role: "user" | "assistant"
  text: string
  /** A picture the visitor attached, as a JPEG data URL. */
  image?: string
  /** Open call times to offer under the message. */
  slots?: string[]
}

/** How much of the conversation Iris is reminded of with each message. */
const HISTORY = 12
const LONGEST_SIDE = 1280

export async function askIris(messages: ChatMessage[]): Promise<{ text: string; slots: string[] }> {
  const history = messages.slice(-HISTORY)
  const response = await fetch("/api/iris", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: history.map(({ role, text, image }, index) => ({
        role,
        text: text || (index === history.length - 1 ? "" : "Here is a picture."),
        image: index === history.length - 1 ? image : undefined,
      })),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  })
  const body = await response.json()
  if (!response.ok) throw new IrisError(body.error)
  return body
}

/** A refusal whose message can be shown to the visitor. */
export class IrisError extends Error {}

/** Shrinks a picture before sending. Redrawing it also drops hidden details such as location. */
export async function preparePicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Canvas is unavailable")
  context.fillStyle = "#fff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL("image/jpeg", 0.8)
}
