/** How a project starts and gets paid for. There is no price list: every project is quoted after an audit. */
export const STEPS = [
  { title: "Book a call", text: "Tell us what your team does today and what slows it down." },
  { title: "We audit your system", text: "We look at how the work runs now, and where it can be simpler or automatic." },
  { title: "You get a quotation", text: "We price your project from what the audit shows. You decide whether to go ahead." },
]

/** Shares of the quoted price, in percent. They must add up to 100. */
export const PAYMENTS = [
  { share: 40, title: "Upfront, for the test pilot", text: "This starts the project. We build a pilot run so you can see the system working." },
  { share: 60, title: "At the final handoff", text: "You pay the rest when we hand over the finished system." },
]
