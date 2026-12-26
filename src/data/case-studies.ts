/** Case study content for AMPL Capital. Keep the status lines accurate as the projects move on. */
export interface Point {
  title: string
  text: string
}

/** Facts from amplcapital.com, checked on 26 December 2026. */
export const CLIENT = {
  name: "AMPL Capital",
  title: "Who AMPL Capital is",
  text: "AMPL Capital is a financial services company working across India and the UK. It started in 2017 and was formerly called Credent Global Finance. Its work covers non-bank lending, asset management, wealth management and investment banking for individuals, companies and financial institutions.",
}

/** In the client's own words, as given to us. Don't reword it. */
export const QUOTE = {
  lead: "This is what I wanted to achieve,",
  point: "zero dependency",
  name: "Aditya Vikram Kanoria",
  role: "MD of AMPL Capital",
}

/** How the dashboards were branded. Colors come from AMPL's own website. */
export const BRANDING = {
  title: "You won’t find our logo in the product",
  text: "We never put our logo on what we build for a client. The product is our branding. These dashboards carry AMPL’s name, logo and colors, so they feel like AMPL’s own internal software.",
  palette: "We took the palette from AMPL’s own website and gave each color one job across both dashboards.",
  /** `share` is the relative height of each band. */
  colors: [
    { name: "White", hex: "#FFFFFF", use: "Panels and tables", share: 5, dark: false },
    { name: "Deep teal", hex: "#006969", use: "Headings and key figures", share: 3, dark: true },
    { name: "Teal", hex: "#028D82", use: "Buttons, links and charts", share: 2, dark: true },
    { name: "Gold", hex: "#F3CC00", use: "Small accents", share: 1, dark: false },
  ],
}

export const COMPLIANCE = {
  title: "Compliance dashboard",
  problem:
    "Two employees coordinate the filings. Their administrator needs to see what is late, what is underway and which deadlines still need confirming.",
  calendar: "FY 2026-27 SEBI compliance calendar",
  /** One entry per filing frequency; totals are derived from these. */
  filings: [
    { frequency: "Quarterly", dated: 20, total: 48 },
    { frequency: "Half-yearly", dated: 6, total: 6 },
    { frequency: "Annual", dated: 3, total: 8 },
  ],
  points: [
    { title: "Employees work the list", text: "Take over a task, confirm its date, then finish it or release it. The earliest deadlines come first." },
    { title: "The administrator sees it all", text: "The same calendar as a read-only table, with status, expected date, due date and days overdue." },
    { title: "Each year sets itself up", text: "From 1 January 2027, every annual cycle starts with fresh copies of the 62 filings. Earlier cycles stay available." },
  ] satisfies Point[],
  status: "Ready for pilot",
  statusText:
    "Ready for supervised testing on one local machine. Shared access and live document search still need verification, and reminder emails are not switched on yet.",
}

export const REGISTER = {
  title: "Benpose dashboard",
  problem:
    "The team needed to replace its shareholder workbook every week without losing the groups it had spent months building.",
  /** Illustrative shares, as in the source. */
  members: [
    { name: "Member A", before: 7000, after: 5000, isNew: false },
    { name: "Member B", before: 1000, after: 5635, isNew: false },
    { name: "Member C", before: 800, after: 800, isNew: true },
  ],
  points: [
    { title: "Groups survive every upload", text: "The team’s group list is kept apart from each incoming workbook, so nobody rebuilds it on upload day." },
    { title: "Nothing publishes unseen", text: "A preview shows the impact without saving it. Publishing repeats the checks, and a failed update leaves the previous register in place." },
    { title: "Any number can be traced", text: "Follow it from the overview to a group to one member’s record. Search covers current and former holders." },
  ] satisfies Point[],
  status: "Live",
  statusText:
    "The first live update took 4.77 seconds of server time to publish after approval. The register matched the workbook total, with a difference of 0 shares.",
  run: [
    { label: "Preview and validation", seconds: 5.92 },
    { label: "Interval before the publish request", seconds: 20.49 },
    { label: "Publication and history update", seconds: 4.77 },
  ],
  runNote: "31.17 seconds from the start of preview to the end of publication. The interval includes time between requests. Server times from one production run, rounded separately. Future runs may vary.",
}

/** Hash route of the full share register write-up. */
export const REGISTER_PATH = "#/case-studies/share-register"

/** Everything else on the full Benpose page. */
export const REGISTER_PAGE = {
  scope: "Product design, data engineering and delivery for AMPL Capital",
  balances: {
    title: "One holder, four weekly balances",
    weeks: [
      { label: "Week 1", shares: 800 },
      { label: "Week 2", shares: 800, note: "Added to group" },
      { label: "Week 3", shares: 1200 },
      { label: "Week 4", shares: 1000 },
    ],
    caption:
      "Illustrative data. In week two, the holder joined a tracked group and still held 800 shares. The dashboard needed to show zero change in that balance.",
  },
  problem: {
    title: "Two reasons a group’s total can move",
    text: "A group can grow because its members hold more shares. It can also grow because an analyst adds an existing holder to the list. A single subtraction mixes those events together.",
    points: [
      { title: "Keep the team’s decisions", text: "We separated the editable group list from each incoming workbook. The team can add members, merge lists or retire a group without repeating that work on upload day." },
      { title: "Keep the evidence visible", text: "Weekly files show balances on reporting dates. They cannot establish exact trade dates or tell a sale from a transfer, so we describe the result as a change in holdings." },
      { title: "Leave unknowns unknown", text: "An unmatched prior balance stays unknown. Treating it as zero could turn an identification gap into a large apparent increase." },
    ] satisfies Point[],
  },
  design: {
    title: "One week for the team. Full history for a question.",
    text: "The overview compares the two most recent reports. When a number needs explaining, the team can follow it from a group to an individual record.",
    path: ["Overview", "Tracked group", "Member record"],
    pathNote: "Illustrative values from the worked example. The plus and minus signs keep increases and decreases readable without color.",
    points: [
      { title: "Review the latest week", text: "Three headline tiles summarize the register. Below them, analysts can sort changes, switch between shares and record counts, and review alerts for large movements." },
      { title: "Trace a holding", text: "Search covers current and former holders. A timeline shows the available reporting dates, and separate results for similar names help the analyst pick the right record." },
      { title: "Explore locations", text: "The map uses city centers. The team can switch between shares and holder counts, and inspect records with missing locations separately." },
      { title: "Manage shared groups", text: "Team members can create, rename, merge and delete groups, then add, remove or pin members. The shared database keeps these edits after a refresh." },
    ] satisfies Point[],
  },
  engineering: {
    title: "How a workbook becomes a published register",
    text: "The upload runs twice. A preview shows the impact without saving it. Publication checks the file and the current register again before committing the update.",
    flow: [
      { title: "Raw workbook", text: "The weekly file, as it arrives." },
      { title: "Filter", text: "Reads the saved group assignments." },
      { title: "Compare", text: "Reads the previous register." },
      { title: "Preview", text: "Shows the impact. Approval repeats the checks, then writes the new snapshot and history together." },
    ] satisfies Point[],
    steps: [
      { title: "Validate the source", text: "Read the reporting date inside the workbook. Check the issuer, required columns, whole-share quantities and declared total. Reject older or duplicate dates." },
      { title: "Apply the master list", text: "Match account identifiers, and use tax identifiers where available, to resolve membership. Preserve separate accounts and flag conflicting group assignments for review." },
      { title: "Reconcile both sides", text: "Track increases and decreases for matched accounts. Count new and exited records separately. Check that their combined movement explains the difference between the two register totals." },
      { title: "Publish only the reviewed result", text: "Compare the new processing result and workbook with the approved preview. If they differ, require another preview. A failed transaction leaves the prior register in place." },
    ] satisfies Point[],
    implementation:
      "Built with Python workbook processing, a shared PostgreSQL database and a browser dashboard. The historical archive supports longer searches without expanding the weekly overview.",
  },
  results: {
    title: "The first live update finished in 4.77 seconds",
    text: "That was the server time for publication after approval. The published register and the workbook total differed by 0 shares.",
    points: [
      { title: "What we tested first", text: "In an isolated rehearsal, we changed memberships, reordered rows, introduced an entry and an exit, and adjusted two holdings. The calculated member change matched the expected +2,635 shares." },
      { title: "What we verified live", text: "The first publication passed reconciliation. An independent database check confirmed the stored row count and share total matched the report. The previous snapshot remained available." },
      { title: "What the team can check next time", text: "Server logs show which processing stage ran, how long it took and whether it succeeded. If a future file fails, the team can start with the recorded check and verify the register before retrying." },
    ] satisfies Point[],
  },
}

/** Hash route of the full compliance write-up. */
export const COMPLIANCE_PATH = "#/case-studies/compliance"

/** Everything else on the full compliance page. */
export const COMPLIANCE_PAGE = {
  scope: "A shared task dashboard for AMPL Capital, reviewed on 26 December 2026",
  calendar: {
    title: "What the workbook revealed",
    text: "The team imported the FY 2026-27 SEBI compliance calendar. More than half the entries need a date or an applicability decision before a countdown can help.",
    note: "Counts reflect the imported calendar in a demonstration environment. It is a working calendar, and this review does not certify statutory deadlines or filing history.",
    points: [
      { title: "Where to start", text: "Quarterly filings account for 28 of the 33 undated records, so they come first." },
      { title: "How a date gets confirmed", text: "For each entry, the team confirms the event, whether it applies and the deadline with the compliance lead before entering a date." },
      { title: "Why the starting count matters", text: "On 26 December, 13 of the 29 fixed dates had passed. The calendar starts with every task open, so earlier filings are checked against their receipts before any date is treated as missed." },
    ] satisfies Point[],
  },
  employee: {
    title: "Employee dashboard",
    text: "Employees use this view to decide what to work on next. The task list and the taken-over list show the earliest deadlines first. Completed keeps finished work separate.",
    lists: [
      { title: "Task list", text: "Filter by urgency or filing frequency. A “Needs date” filter isolates unresolved entries. “Take over” moves a task into the active list." },
      { title: "Taken over", text: "Change the date once a deadline is confirmed. “Release task” returns the item to the available list." },
      { title: "Completed", text: "“Done” moves a task here and removes it from the open counts. It records a status change only, so the filing receipt is checked first." },
    ] satisfies Point[],
    exampleTitle: "Example: Shareholding Pattern (XBRL)",
    example: "Check the quarter and the LODR reference, confirm the deadline, then take over the task. Check the filing receipt before selecting “Done”.",
  },
  administrator: {
    title: "Administrator dashboard",
    text: "The administrator uses a read-only table to decide where to follow up. When an employee takes over a filing, its status changes from Unassigned to In progress after sync. “Done” changes it to Completed.",
    stripTitle: "A filing due on 21 July",
    /** Day of July, with the urgency label the dashboard gives it. */
    days: [
      { day: 17, label: "3+ days away" },
      { day: 18, label: "3+ days away", mark: "Internal target" },
      { day: 19, label: "Next 1-2 days" },
      { day: 20, label: "Next 1-2 days" },
      { day: 21, label: "Due today", mark: "Due date" },
      { day: 22, label: "Past due" },
    ],
    stripNote: "The internal target falls three calendar days before the due date. Passing the target alone does not make a filing overdue.",
    points: [
      { title: "Urgency at a glance", text: "Each row is colored by calendar days: past due, due today, the next one or two days, or three and more days away. Employees can choose their own palette." },
      { title: "What the table leaves out", text: "It omits owner names, so a manager can see that work is underway but not who handled it. Overdue and undated work are reviewed separately." },
    ] satisfies Point[],
  },
  system: {
    title: "How the dashboards stay in sync",
    text: "Both pages use one calendar service. A browser keeps a local copy, so employees can see the calendar while a connection is unavailable.",
    flow: [
      { title: "Web interface", text: "The employee and administrator pages." },
      { title: "Calendar API", text: "Reads and saves a year with its revision." },
      { title: "Neon Postgres", text: "Holds the master templates and a separate task snapshot for each cycle." },
    ] satisfies Point[],
    points: [
      { title: "When a save is pending", text: "The page checks for updates about once a minute. “Sync pending” means another browser may still show older data, so the saved revision is confirmed first." },
      { title: "The January restart", text: "From 1 January 2027, each annual cycle starts with fresh copies of the 62 templates and dates shift forward a year. Manual additions do not repeat automatically." },
      { title: "Year-end review", text: "Earlier cycles remain available. The team checks both years for unfinished work and validates event-based dates before relying on a new calendar." },
    ] satisfies Point[],
  },
  reminders: {
    title: "What happens before a deadline",
    text: "The compliance team plans to send reminders to two designated employees. Templates cover five stages. Delivery is switched off, and no reminders were sent during this review.",
    stages: [
      { title: "3 days before", text: "Review the filing and collect the required documents." },
      { title: "2 days before", text: "Check outstanding work and flag blockers." },
      { title: "1 day before", text: "Confirm readiness and final approvals." },
      { title: "Due today", text: "Complete the filing and verify the receipt." },
      { title: "Overdue", text: "Escalate open work and agree on a recovery date." },
    ] satisfies Point[],
    note: "The templates skip completed tasks, missing dates and deadlines more than three days away. A preview lets the team review the wording and layout without contacting anyone.",
  },
  search: {
    title: "How a keyword reaches OneDrive",
    text: "Both dashboards have a search view. The intended experience is to enter a keyword, see matching files and open a preview without leaving the dashboard.",
    points: [
      { title: "Search path", text: "The search service asks Microsoft Graph for matches in one designated folder of a drive reported at about 1 TB. It checks the drive and folder path of each result, and keeps no local full-text index." },
      { title: "Where it stands", text: "All 14 local search tests passed on 26 December, but the last live keyword check failed. Live matching, previews and update speed remain unverified." },
      { title: "What would prove it works", text: "After an authorized sign-in, find a known file by name and by a phrase found only inside it. Open its preview on both dashboards, and check that a file outside the folder stays excluded." },
    ] satisfies Point[],
  },
  next: {
    title: "What the pilot needs to prove",
    text: "The supervised walkthrough goes ahead on one local machine. The shared rollout waits until the team can demonstrate these checks.",
    points: [
      { title: "Compliance lead", text: "Reconcile the 13 past dates, review the 33 undated entries and check the January cycle against the source calendar." },
      { title: "IT administrator", text: "Review file permissions, and verify results inside the folder, exclusions and previews." },
      { title: "Application team", text: "Provide secure hosting with sign-in, and enforce permissions so administrators cannot change tasks." },
      { title: "Two employees", text: "Use a test copy to try simultaneous edits, release, completion, offline recovery and reload. Check that both views agree and no change is silently lost." },
      { title: "Pilot owner", text: "Measure time to find a file, sync delay, unresolved deadlines and failed saves. Compare with a manual baseline before claiming time savings." },
      { title: "Reminder delivery", text: "Set the dispatch time and a repeat policy, and record each send to prevent duplicates. Delivery stays off while past filings are reconciled." },
    ] satisfies Point[],
  },
}
