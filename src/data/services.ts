/**
 * Services section content. The eight services mirror the automation
 * templates in deployment/seai-v1/n8n-10-client-baseline/templates.
 * The enquiries are invented examples and are labelled as such on the page.
 */
export const SERVICES = [
  { id: "capture", name: "Capture the lead", description: "Every form, message and missed call lands in one place." },
  { id: "qualify", name: "Qualify it", description: "Sort serious buyers from the just-looking." },
  { id: "crm", name: "Update your CRM", description: "Records fill themselves in. Nobody copies and pastes." },
  { id: "follow-up", name: "Follow up", description: "A reply goes out while they still care." },
  { id: "book", name: "Book the appointment", description: "Offer a time, agree it, put it in the calendar." },
  { id: "notify", name: "Tell your team", description: "The right person hears about it, on the channel they use." },
  { id: "onboard", name: "Onboard the customer", description: "Forms, documents and first steps, in the right order." },
  { id: "report", name: "Report back", description: "A plain summary of what came in and what came of it." },
] as const

export type ServiceId = (typeof SERVICES)[number]["id"]

export interface Enquiry {
  business: string
  from: string
  message: string
  /** What each service does with this enquiry. */
  results: Record<ServiceId, string>
}

export const ENQUIRIES: Enquiry[] = [
  {
    business: "Dental clinic",
    from: "Riya",
    message: "Hi, do you have a slot for a cleaning this week?",
    results: {
      capture: "Riya, dental cleaning, this week",
      qualify: "New patient, ready to book",
      crm: "Riya added as a new patient",
      "follow-up": "“Hi Riya, Thursday at 4 is free. Shall I hold it?”",
      book: "Cleaning, Thursday at 4 pm",
      notify: "Front desk: new patient on Thursday at 4",
      onboard: "Intake form and directions sent to Riya",
      report: "This week: Riya asked, Riya booked",
    },
  },
  {
    business: "Property agent",
    from: "Arjun",
    message: "Is the 2-bedroom flat still available? I can visit on Saturday.",
    results: {
      capture: "Arjun, 2-bedroom flat, wants a visit",
      qualify: "Has a date in mind, worth a call today",
      crm: "Arjun linked to the 2-bedroom listing",
      "follow-up": "“Hi Arjun, it is. Does Saturday at 11 suit you?”",
      book: "Site visit, Saturday at 11 am",
      notify: "Agent on duty: site visit on Saturday at 11",
      onboard: "Floor plan and document list sent to Arjun",
      report: "This week: Arjun asked, visit booked",
    },
  },
  {
    business: "Online shop",
    from: "Meera",
    message: "Do you take bulk orders? I need 200 gift boxes by March.",
    results: {
      capture: "Meera, 200 gift boxes, by March",
      qualify: "Large order with a deadline, top priority",
      crm: "Meera saved as a wholesale enquiry",
      "follow-up": "“Hi Meera, we do. Can we call you tomorrow at 10?”",
      book: "Order call, tomorrow at 10 am",
      notify: "Sales: 200-box order, call tomorrow at 10",
      onboard: "Order form and design options sent to Meera",
      report: "This week: Meera asked, call booked",
    },
  },
]
