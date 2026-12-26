/** The three services, in the order a system goes through them. */
export const SERVICES = [
  {
    id: "architecture",
    name: "System architecture",
    description: "We map how your tools, data and people connect, and plan the structure before anything gets built.",
  },
  {
    id: "design",
    name: "Designing and redesigning",
    description: "We design new systems from scratch, and rework the ones you already have when they slow you down.",
  },
  {
    id: "automation",
    name: "System automation",
    description: "We make the system handle the repetitive steps itself, so your team only does what needs a person.",
  },
] as const

export type ServiceId = (typeof SERVICES)[number]["id"]
