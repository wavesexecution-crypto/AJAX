import administrator from "@/assets/compliance/administrator.webp"
import employee from "@/assets/compliance/employee.webp"
import type { Shot } from "@/data/register-tour"

/** Both show the starting calendar, not AMPL's filing status. Keep that note with them. */
const NOTE =
  "Demonstration with syncing paused. It shows the starting calendar, where every task is still open, and does not represent current filing status."

export const EMPLOYEE_SCREEN: Shot = {
  src: employee,
  width: 2320,
  height: 972,
  alt: "Employee task list with urgency and frequency filters, a Needs date filter and a Take over button on each filing",
  title: "What an employee sees",
  text: NOTE,
}

export const ADMINISTRATOR_SCREEN: Shot = {
  src: administrator,
  width: 2320,
  height: 972,
  alt: "Administrator’s read-only table with each filing’s status, expected date, due date and days overdue",
  title: "What the administrator sees",
  text: NOTE,
}
