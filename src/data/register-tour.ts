import alerts from "@/assets/share-register/alerts.webp"
import groups from "@/assets/share-register/groups.webp"
import history from "@/assets/share-register/history.webp"
import integrity from "@/assets/share-register/integrity.webp"
import members from "@/assets/share-register/members.webp"
import overview from "@/assets/share-register/overview.webp"
import region from "@/assets/share-register/region.webp"
import search from "@/assets/share-register/search.webp"
import upload from "@/assets/share-register/upload.webp"

/**
 * Screenshots of the share register dashboard. The interface is
 * real and the data is fictional. The images keep AMPL's colors and
 * logo. Our logo and name must never appear in them.
 */
export interface Shot {
  src: string
  width: number
  height: number
  alt: string
  title: string
  text: string
}

export interface TourStop {
  title: string
  text?: string
  shots: Shot[]
}

/** Opens the case study page, and shown on the homepage. */
export const OVERVIEW: Shot = { src: overview, width: 1550, height: 765, alt: "Overview with three headline figures, weekly movement, validation and closing price range", title: "Overview", text: "The weekly row puts new and exited holders beside validation results and closing price ranges." }

export const TOUR_INTRO = {
  title: "Inside the dashboard",
  text: "These are screens from the actual interface, in AMPL’s colors, with a fictional register. Its share total is the same in both weeks, yet the balances inside two groups moved substantially.",
}

export const TOUR: TourStop[] = [
  {
    title: "See what needs a closer look",
    shots: [
      { src: alerts, width: 922, height: 479, alt: "Smart Alerts listing Orchid Circle up 1,35,000 shares and Cedar Partners down 1,20,000", title: "Smart Alerts", text: "Orchid Circle gained 1,35,000 shares while Cedar Partners fell by 1,20,000. The alert gives an analyst a reason to investigate. The member list explains the change." },
    ],
  },
  {
    title: "From a group total to four records",
    shots: [
      { src: groups, width: 1531, height: 933, alt: "Tracked groups table with the rename, merge and delete menu open", title: "Tracked groups", text: "Right-click a group to rename, merge or delete it. Select the row to inspect its members." },
      { src: members, width: 1550, height: 933, alt: "Orchid Circle’s four members with previous and current holdings", title: "Group members", text: "Orchid Circle gained 1,35,000 shares across four records. Two balances rose, one fell and one stayed flat. The pinned member appears first." },
    ],
  },
  {
    title: "Find the right record",
    shots: [
      { src: search, width: 1531, height: 988, alt: "Shareholder search for Orchid showing five current holders and one no longer in the register", title: "Search", text: "The search includes former holders. A status label distinguishes them from holders in the latest register." },
      { src: history, width: 1476, height: 725, alt: "Line chart of one holder’s shares across 26 weekly reports, rising from 80,000 to 2,84,000", title: "Holding history", text: "Orchid One gained 2,04,000 shares across the selected period. The latest week accounts for 9,000 of that increase." },
    ],
  },
  {
    title: "See where holdings are concentrated",
    text: "Switch between shares and holder counts to see whether the cities with the largest positions also have the most records.",
    shots: [
      { src: region, width: 1550, height: 988, alt: "Map of India with a circle on each city and a ranked list led by Mumbai with 13,00,000 shares", title: "Region", text: "In this example, Mumbai accounts for 13,00,000 of the 50,00,000 shares. Filter by reporting date, shareholder category or holding range. The map displays city centers and keeps individual addresses off it." },
    ],
  },
  {
    title: "Check the file, then check the result",
    text: "The upload tool previews a proposed update. The integrity tool examines the register already on file.",
    shots: [
      { src: upload, width: 922, height: 279, alt: "Upload window with a drop area for the raw workbook", title: "Before publication", text: "Choose the raw workbook. The team can review the comparison before committing changes to the shared register." },
      { src: integrity, width: 922, height: 669, alt: "Data Integrity Centre showing matching record and share totals, seven missing tax identifiers and five unclassified locations", title: "After publication", text: "The totals agree, but seven records lack a valid tax identifier and five have no classified location. These counts can overlap. Keeping them visible helps the team investigate data quality separately from share totals." },
    ],
  },
]
