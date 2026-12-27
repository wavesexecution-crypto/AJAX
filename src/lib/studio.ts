import { useState } from "react"

export interface Question {
  ask: string
  answers: string[]
}
interface Asked {
  opener: string
  brief: string
  language: string
  questions: Question[]
  /** A website was given but could not be opened. */
  siteMissed: boolean
}
export interface Made {
  headline: string
  products: { name: string; line: string; detail: string }[]
}

class StudioError extends Error {}

async function request<T>(body: unknown): Promise<T> {
  const response = await fetch("/api/studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const result = await response.json()
  if (!response.ok) throw new StudioError(result.error)
  return result
}

/** Longest note the booking form accepts. */
const MAX_NOTE = 500

/**
 * One visit to the product studio: the business, three answers, then the
 * products. Lives outside the popup, so closing it loses nothing.
 */
export function useStudio() {
  const [business, setBusiness] = useState("")
  const [asked, setAsked] = useState<Asked | null>(null)
  const [answers, setAnswers] = useState<string[]>([])
  const [made, setMade] = useState<Made | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (task: () => Promise<void>) => {
    setError(null)
    setWorking(true)
    try {
      await task()
    } catch (reason) {
      setError(reason instanceof StudioError ? reason.message : "That didn’t go through. Check your connection and try again.")
    } finally {
      setWorking(false)
    }
  }

  const create = (from: Asked, told: string[]) =>
    run(async () => {
      setMade(await request<Made>({
        brief: from.brief,
        language: from.language,
        answers: from.questions.map(({ ask }, index) => ({ ask, answer: told[index] })),
      }))
    })

  return {
    business, setBusiness, asked, answers, made, working, error,
    begin: () => run(async () => { setAsked(await request<Asked>({ business: business.trim() })) }),
    answer: (text: string) => {
      if (!asked) return
      const told = [...answers, text]
      setAnswers(told)
      if (told.length === asked.questions.length) void create(asked, told)
    },
    retry: () => { if (asked) void create(asked, answers) },
    back: () => {
      setError(null)
      if (answers.length) setAnswers(answers.slice(0, -1))
      else setAsked(null)
    },
    restart: () => {
      setBusiness("")
      setAsked(null)
      setAnswers([])
      setMade(null)
      setError(null)
    },
    /** What Amey should know before the call. The visitor sees and can edit it. */
    note: () => [
      made && `Products from Iris: ${made.products.map(({ name }) => name).join(", ")}.`,
      `Business: ${business.trim().slice(0, 200)}`,
      answers.length > 0 && `Told Iris: ${answers.join("; ")}`,
    ].filter(Boolean).join("\n").slice(0, MAX_NOTE),
  }
}

export type Studio = ReturnType<typeof useStudio>
