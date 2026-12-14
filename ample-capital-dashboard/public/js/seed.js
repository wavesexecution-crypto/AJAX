// Fictional demo seed data for AMPL Capital (amplcapital.com).
// Every person, phone number, and email below is invented for demonstration
// only — no real customer or employee data. Emails use example.com; phone
// numbers are masked. NOTE: an earlier build seeded data for the unrelated
// amplecapital.in (Udaipur) firm; that has been discarded entirely.
import { emptyOnboarding, ONBOARDING_STEPS } from './logic.js';

const DAY = 86400000;
const iso = (daysAgo, now) => new Date(now.getTime() - daysAgo * DAY).toISOString();
const isoDate = (daysFromNow, now) => new Date(now.getTime() + daysFromNow * DAY).toISOString().slice(0, 10);

function filledOnboarding(doneKeys, now, daysAgo = 20) {
  const ob = emptyOnboarding();
  for (const k of doneKeys) ob[k] = { done: true, date: iso(daysAgo, now) };
  return ob;
}

export function seedDb(now = new Date()) {
  const users = [
    { id: 'U-1', name: 'Rohan Kapoor (Demo)', initials: 'RK', role: 'Admin', title: 'Operations Head' },
    { id: 'U-2', name: 'Sana Merchant (Demo)', initials: 'SM', role: 'Advisor', title: 'Wealth Advisor' },
    { id: 'U-3', name: 'Dev Patel (Demo)', initials: 'DP', role: 'Operations', title: 'Operations Executive' },
    { id: 'U-4', name: 'Isha Nair (Demo)', initials: 'IN', role: 'Viewer', title: 'Read-only Viewer' },
  ];

  const leads = [
    { id: 'L-1001', name: 'Aarav Mehta', city: 'Mumbai', phone: '+91 98*** **210', email: 'aarav.mehta@example.com', serviceInterest: 'wealth-management', goalType: 'Home Purchase', source: 'Website Contact Form', stage: 'New Enquiry', ownerId: '', segment: 'Investor — India', createdAt: iso(0, now), updatedAt: iso(0, now), notes: 'Asked how loans + investments fit one plan for a first home.' },
    { id: 'L-1002', name: 'Sneha Kothari', city: 'Mumbai', phone: '+91 97*** **845', email: 'sneha.k@example.com', serviceInterest: 'asset-management', goalType: 'Wealth Creation', source: 'Blog / Media', stage: 'Contacted', ownerId: 'U-2', segment: 'Professional', createdAt: iso(1, now), updatedAt: iso(1, now), notes: 'Interested in curated PMS strategies. Prefers morning calls.' },
    { id: 'L-1003', name: 'Nikhil Agarwal', city: 'Mumbai', phone: '+91 94*** **117', email: 'nikhil.a@example.com', serviceInterest: 'nbfc', goalType: 'Business Growth', source: 'Referral', stage: 'Discovery Meeting', ownerId: 'U-1', segment: 'Entrepreneur / SME', createdAt: iso(3, now), updatedAt: iso(2, now), notes: 'Needs short-term bridge finance before a planned fundraise.' },
    { id: 'L-1004', name: 'Meera Joshi', city: 'London', phone: '+91 96*** **632', email: 'meera.j@example.com', serviceInterest: 'wealth-management', goalType: 'Retirement', source: 'Website Contact Form', stage: 'Plan Shared', ownerId: 'U-2', segment: 'Investor — UK / Cross-Border', createdAt: iso(6, now), updatedAt: iso(1, now), notes: 'Cross-border plan shared; UK/India split under review.' },
    { id: 'L-1005', name: 'Rohan Banerjee', city: 'Mumbai', phone: '+91 99*** **304', email: 'rohan.b@example.com', serviceInterest: 'nbfc', goalType: 'Business Growth', source: 'Phone', stage: 'Onboarding', ownerId: 'U-3', segment: 'Entrepreneur / SME', createdAt: iso(9, now), updatedAt: iso(2, now), notes: 'SME lending onboarding; documents handled in the lending system.' },
    { id: 'L-1006', name: 'Farah Sheikh', city: 'London', phone: '+91 98*** **778', email: 'farah.s@example.com', serviceInterest: 'wealth-management', goalType: 'Custom Goal', source: 'Website Contact Form', stage: 'Contacted', ownerId: 'U-1', segment: 'Investor — UK / Cross-Border', createdAt: iso(2, now), updatedAt: iso(2, now), notes: 'UK-based; wants one view across India-linked investments.' },
    { id: 'L-1007', name: 'Vikram Chauhan', city: 'Mumbai', phone: '+91 93*** **451', email: 'vikram.c@example.com', serviceInterest: 'capital-advisors', goalType: 'Wealth Creation', source: 'Office Visit', stage: 'New Enquiry', ownerId: '', segment: 'Corporate', createdAt: iso(0, now), updatedAt: iso(0, now), notes: 'Walked in asking about advisory for a property transaction.' },
    { id: 'L-1008', name: 'Ananya Iyer', city: 'Mumbai', phone: '+91 95*** **920', email: 'ananya.i@example.com', serviceInterest: 'wealth-management', goalType: 'Child Education', source: 'WhatsApp', stage: 'Discovery Meeting', ownerId: 'U-2', segment: 'Young Investor', createdAt: iso(4, now), updatedAt: iso(3, now), notes: 'Education goal alongside existing insurance cover.' },
    { id: 'L-1009', name: 'Kunal Shah', city: 'Delhi', phone: '+91 97*** **066', email: 'kunal.s@example.com', serviceInterest: 'investment-banking', goalType: 'Business Growth', source: 'Blog / Media', stage: 'Lost', ownerId: 'U-2', segment: 'Corporate', createdAt: iso(18, now), updatedAt: iso(12, now), notes: 'Lost: decided to postpone the fundraise to next quarter.' },
    { id: 'L-1010', name: 'Divya Nair', city: 'Mumbai', phone: '+91 96*** **519', email: 'divya.n@example.com', serviceInterest: 'asset-management', goalType: 'Retirement', source: 'Referral', stage: 'Plan Shared', ownerId: 'U-1', segment: 'Investor — India', createdAt: iso(11, now), updatedAt: iso(4, now), notes: 'Reviewing a multi-asset basket for retirement.' },
    { id: 'L-1011', name: 'Arjun Singh Rathore', city: 'Mumbai', phone: '+91 98*** **283', email: 'arjun.r@example.com', serviceInterest: 'general', goalType: 'Home Purchase', source: 'Phone', stage: 'New Enquiry', ownerId: '', segment: 'Professional', createdAt: iso(0, now), updatedAt: iso(0, now), notes: 'Not sure which service fits; wants a first conversation.' },
    { id: 'L-1012', name: 'Poonam Gupta', city: 'Mumbai', phone: '+91 94*** **874', email: 'poonam.g@example.com', serviceInterest: 'wealth-management', goalType: 'Home Purchase', source: 'Website Contact Form', stage: 'Converted', ownerId: 'U-2', segment: 'Investor — India', createdAt: iso(25, now), updatedAt: iso(20, now), notes: 'Converted to client C-1004.' },
    { id: 'L-1013', name: 'Sameer Khan', city: 'Mumbai', phone: '+91 99*** **651', email: 'sameer.k@example.com', serviceInterest: 'nbfc', goalType: 'Business Growth', source: 'Blog / Media', stage: 'On Hold', ownerId: 'U-3', segment: 'Entrepreneur / SME', createdAt: iso(14, now), updatedAt: iso(10, now), notes: 'On hold: in fundraise discussions elsewhere; resume next month.' },
    { id: 'L-1014', name: 'Ishita Bansal', city: 'London', phone: '+91 97*** **390', email: 'ishita.b@example.com', serviceInterest: 'asset-management', goalType: 'Wealth Creation', source: 'Website Contact Form', stage: 'Contacted', ownerId: 'U-2', segment: 'Investor — UK / Cross-Border', createdAt: iso(5, now), updatedAt: iso(5, now), notes: 'Cross-border portfolio enquiry; asked for a structured first discussion.' },
  ];

  const allSteps = ONBOARDING_STEPS.map((s) => s.key);
  const clients = [
    { id: 'C-1001', name: 'Meera Joshi', city: 'London', phone: '+91 96*** **632', email: 'meera.j@example.com', segment: 'Investor — UK / Cross-Border', ownerId: 'U-2', goals: ['Retirement', 'Wealth Creation'], status: 'Active', since: iso(40, now), consent: { status: 'Recorded', date: iso(38, now) }, riskProfile: { status: 'Recorded', date: iso(37, now) }, onboarding: filledOnboarding(allSteps.slice(0, 7), now, 30) },
    { id: 'C-1002', name: 'Nikhil Agarwal', city: 'Mumbai', phone: '+91 94*** **117', email: 'nikhil.a@example.com', segment: 'Entrepreneur / SME', ownerId: 'U-1', goals: ['Business Growth'], status: 'Active', since: iso(90, now), consent: { status: 'Recorded', date: iso(88, now) }, riskProfile: { status: 'Recorded', date: iso(85, now) }, onboarding: filledOnboarding(allSteps, now, 80) },
    { id: 'C-1003', name: 'Harsh Vardhan', city: 'Mumbai', phone: '+91 98*** **114', email: 'harsh.v@example.com', segment: 'Corporate', ownerId: 'U-1', goals: ['Business Growth', 'Wealth Creation'], status: 'Active', since: iso(200, now), consent: { status: 'Recorded', date: iso(198, now) }, riskProfile: { status: 'Recorded', date: iso(190, now) }, onboarding: filledOnboarding(allSteps, now, 180) },
    { id: 'C-1004', name: 'Poonam Gupta', city: 'Mumbai', phone: '+91 94*** **874', email: 'poonam.g@example.com', segment: 'Investor — India', ownerId: 'U-2', goals: ['Home Purchase'], status: 'Onboarding', since: iso(20, now), consent: { status: 'Recorded', date: iso(19, now) }, riskProfile: { status: 'Not recorded', date: null }, onboarding: filledOnboarding(allSteps.slice(0, 3), now, 15) },
    { id: 'C-1005', name: 'Lakshmi Menon', city: 'Mumbai', phone: '+91 95*** **207', email: 'lakshmi.m@example.com', segment: 'Investor — India', ownerId: 'U-2', goals: ['Retirement'], status: 'Active', since: iso(320, now), consent: { status: 'Recorded', date: iso(318, now) }, riskProfile: { status: 'Recorded', date: iso(300, now) }, onboarding: filledOnboarding(allSteps, now, 290) },
    { id: 'C-1006', name: 'Tarun Paliwal', city: 'Mumbai', phone: '+91 97*** **556', email: 'tarun.p@example.com', segment: 'Entrepreneur / SME', ownerId: 'U-3', goals: ['Business Growth'], status: 'Onboarding', since: iso(12, now), consent: { status: 'Not recorded', date: null }, riskProfile: { status: 'Not recorded', date: null }, onboarding: filledOnboarding(allSteps.slice(0, 2), now, 10) },
    { id: 'C-1007', name: 'Zoya Ansari', city: 'London', phone: '+91 98*** **901', email: 'zoya.a@example.com', segment: 'Investor — UK / Cross-Border', ownerId: 'U-1', goals: ['Child Education', 'Home Purchase'], status: 'Active', since: iso(150, now), consent: { status: 'Recorded', date: iso(148, now) }, riskProfile: { status: 'Recorded', date: iso(140, now) }, onboarding: filledOnboarding(allSteps, now, 130) },
    { id: 'C-1008', name: 'Manish Kothari', city: 'Mumbai', phone: '+91 93*** **438', email: 'manish.k@example.com', segment: 'HNI / Family Office', ownerId: 'U-2', goals: ['Wealth Creation'], status: 'Active', since: iso(260, now), consent: { status: 'Recorded', date: iso(258, now) }, riskProfile: { status: 'Recorded', date: iso(250, now) }, onboarding: filledOnboarding(allSteps, now, 240) },
  ];

  const engagements = [
    { id: 'E-1001', clientId: 'C-1001', serviceId: 'wealth-management', status: 'Under review', updatedAt: iso(6, now) },
    { id: 'E-1002', clientId: 'C-1001', serviceId: 'asset-management', status: 'Plan in progress', updatedAt: iso(4, now) },
    { id: 'E-1003', clientId: 'C-1002', serviceId: 'nbfc', status: 'Under review', updatedAt: iso(9, now) },
    { id: 'E-1004', clientId: 'C-1002', serviceId: 'capital-advisors', status: 'Recorded externally', updatedAt: iso(15, now) },
    { id: 'E-1005', clientId: 'C-1003', serviceId: 'investment-banking', status: 'Under review', updatedAt: iso(12, now) },
    { id: 'E-1006', clientId: 'C-1004', serviceId: 'wealth-management', status: 'Plan in progress', updatedAt: iso(3, now) },
    { id: 'E-1007', clientId: 'C-1005', serviceId: 'asset-management', status: 'Under review', updatedAt: iso(20, now) },
    { id: 'E-1008', clientId: 'C-1006', serviceId: 'nbfc', status: 'Discovery', updatedAt: iso(2, now) },
    { id: 'E-1009', clientId: 'C-1007', serviceId: 'wealth-management', status: 'Under review', updatedAt: iso(8, now) },
    { id: 'E-1010', clientId: 'C-1008', serviceId: 'asset-management', status: 'Recorded externally', updatedAt: iso(25, now) },
    { id: 'E-1011', clientId: 'C-1003', serviceId: 'wealth-management', status: 'Under review', updatedAt: iso(30, now) },
  ];

  const tasks = [
    { id: 'T-1001', title: 'Call Sneha Kothari — PMS strategy discussion', type: 'Follow-up', leadId: 'L-1002', clientId: '', ownerId: 'U-2', priority: 'High', status: 'Open', dueDate: isoDate(-1, now), createdAt: iso(1, now), notes: 'Prefers morning calls.' },
    { id: 'T-1002', title: 'Share home + loan plan outline with Aarav Mehta', type: 'Follow-up', leadId: 'L-1001', clientId: '', ownerId: 'U-1', priority: 'High', status: 'Open', dueDate: isoDate(0, now), createdAt: iso(0, now), notes: '' },
    { id: 'T-1003', title: 'Schedule discovery meeting — Nikhil Agarwal (NBFC)', type: 'Meeting', leadId: 'L-1003', clientId: 'C-1002', ownerId: 'U-1', priority: 'Normal', status: 'In Progress', dueDate: isoDate(1, now), createdAt: iso(2, now), notes: 'Bridge-finance context; documents stay in lending system.' },
    { id: 'T-1004', title: 'Send plan copy to Meera Joshi', type: 'Send Document', leadId: 'L-1004', clientId: 'C-1001', ownerId: 'U-2', priority: 'Normal', status: 'In Progress', dueDate: isoDate(-2, now), createdAt: iso(4, now), notes: 'Via email; confirm receipt across time zones.' },
    { id: 'T-1005', title: 'Record consent for Tarun Paliwal', type: 'Onboarding', leadId: '', clientId: 'C-1006', ownerId: 'U-3', priority: 'Normal', status: 'Open', dueDate: isoDate(2, now), createdAt: iso(5, now), notes: 'Before any document collection.' },
    { id: 'T-1006', title: 'Risk profile workshop — Poonam Gupta', type: 'Onboarding', leadId: 'L-1012', clientId: 'C-1004', ownerId: 'U-2', priority: 'High', status: 'Open', dueDate: isoDate(3, now), createdAt: iso(6, now), notes: '' },
    { id: 'T-1007', title: 'First review reminder — Nikhil Agarwal', type: 'Review', leadId: '', clientId: 'C-1002', ownerId: 'U-1', priority: 'Low', status: 'Open', dueDate: isoDate(14, now), createdAt: iso(7, now), notes: '' },
    { id: 'T-1008', title: 'Cross-border guidance call — Farah Sheikh', type: 'Call', leadId: 'L-1006', clientId: '', ownerId: 'U-1', priority: 'Normal', status: 'Open', dueDate: isoDate(1, now), createdAt: iso(2, now), notes: 'Explain documents are verified externally.' },
    { id: 'T-1009', title: 'Quarterly review prep — Lakshmi Menon', type: 'Review', leadId: '', clientId: 'C-1005', ownerId: 'U-2', priority: 'Normal', status: 'Done', dueDate: isoDate(-5, now), createdAt: iso(20, now), notes: 'Completed last week.' },
    { id: 'T-1010', title: 'Walk-in follow-up — Vikram Chauhan', type: 'Follow-up', leadId: 'L-1007', clientId: '', ownerId: 'U-3', priority: 'Normal', status: 'Open', dueDate: isoDate(-3, now), createdAt: iso(0, now), notes: 'Asked about property advisory.' },
    { id: 'T-1011', title: 'Resume Sameer Khan NBFC enquiry', type: 'Follow-up', leadId: 'L-1013', clientId: '', ownerId: 'U-3', priority: 'Low', status: 'Open', dueDate: isoDate(18, now), createdAt: iso(10, now), notes: 'In fundraise discussions; check back next month.' },
    { id: 'T-1012', title: 'Annual review scheduling — Harsh Vardhan', type: 'Review', leadId: '', clientId: 'C-1003', ownerId: 'U-1', priority: 'Normal', status: 'In Progress', dueDate: isoDate(5, now), createdAt: iso(9, now), notes: '' },
  ];

  const tickets = [
    { id: 'S-1001', subject: 'Cannot log in to AMPL Wealth app', category: 'Portfolio / App Help', clientId: '', clientName: 'Zoya Ansari', channel: 'Phone', status: 'In Progress', priority: 'High', ownerId: 'U-3', dueDate: isoDate(0, now), createdAt: iso(1, now), notes: 'Guided to the app reset flow. No credentials handled by staff.' },
    { id: 'S-1002', subject: 'How do I download my statement?', category: 'Statement Guidance', clientId: 'C-1001', clientName: 'Meera Joshi', channel: 'Email', status: 'Open', priority: 'Normal', ownerId: 'U-2', dueDate: isoDate(1, now), createdAt: iso(0, now), notes: 'Explain self-service statement download.' },
    { id: 'S-1003', subject: 'SME loan eligibility question', category: 'Loan Enquiry', clientId: 'C-1002', clientName: 'Nikhil Agarwal', channel: 'Office Visit', status: 'Waiting on Client', priority: 'Normal', ownerId: 'U-3', dueDate: isoDate(4, now), createdAt: iso(3, now), notes: 'Client to share financials through the lending channel.' },
    { id: 'S-1004', subject: 'Request for portfolio review meeting', category: 'Plan Review Request', clientId: 'C-1005', clientName: 'Lakshmi Menon', channel: 'Phone', status: 'Open', priority: 'Low', ownerId: 'U-2', dueDate: isoDate(-1, now), createdAt: iso(2, now), notes: '' },
    { id: 'S-1005', subject: 'General question on bridge finance', category: 'General Query', clientId: '', clientName: 'Rohan Banerjee', channel: 'Website Contact Form', status: 'Resolved', priority: 'Low', ownerId: 'U-3', dueDate: isoDate(-2, now), createdAt: iso(4, now), notes: 'Answered generally; detailed assessment needs discovery.' },
  ];

  const audit = [
    { ts: iso(2, now), actor: 'U-1', action: 'lead.stage', detail: 'Nikhil Agarwal → Discovery Meeting' },
    { ts: iso(1, now), actor: 'U-2', action: 'task.create', detail: 'Call Sneha Kothari — PMS strategy discussion' },
    { ts: iso(0, now), actor: 'U-3', action: 'ticket.status', detail: 'S-1001 → In Progress' },
  ];

  return {
    version: 2,
    seededAt: now.toISOString(),
    users, leads, clients, engagements, tasks, tickets, audit,
    counters: { lead: 1015, client: 1009, task: 1013, ticket: 1006, engagement: 1012 },
  };
}
