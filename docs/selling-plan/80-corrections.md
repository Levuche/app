# 80 Corrections, found while the tickets were written (Dec 28, 2026)

This file wins over 10 to 70 where they differ. 00-master stays above it. All 284 packages have a ticket in Levuche/app now, by the owner's word of Dec 28 ("make sure that everything as planned is put over on the GitHub"). That replaces 70-work 1.1 ("has no ticket") and 7.3 ("never at once"). Nobody starts a ticket with the label `waits for a go` before the owner says so on its parent.

| Package | What didn't fit | What holds |
|---|---|---|
| All | New database changes are numbered 0095 to 0101 in 31-data; the app is at 0105 | Take the next free number at the time. The content stays |
| All | "Selling" in the site's menu | It is called "Store" since app#1659 |
| P0-32 | Seven imports of Next named | An eighth: `src/components/data-table/filter-list.tsx` |
| P0-35, P0-37 | Both name the matching kit version | Whichever comes second takes it over |
| P1-60 | "The last day counts hours" | Buyers never see hours (20-design). Days only |
| P1-76, P1-79 | The order panel goes before the refund part is on the order's page | The panel's actions stay possible until P1-79 is in |
| P1-89 | Contact after payments | Who sells is asked first, as built in P1-82a |
| P1-111b | "Choice of a country", without a control on any screen | No control. The country rule decides, in neutral words |
| P1-112 | The "sold out" stock job has no contract | Open: write the contract before this ticket starts |
| P1-117 | The owner's note holds 300 letters, the email cuts at 200 | 200 in both |
| P1-121 | 30 days before new terms count | The 30 days hold |
| P1-125 | Large sellers in its list | Only once shipped products sell |
| P2-24 | The health page asks two services that come later (P2-22, P2-23) | It lists them as "not there yet" and stays green |
| P2-31 | `terms.tsx` or `fan-terms.tsx` | `fan-terms.tsx` |
| P2-33 | "Ending a device" | No list of devices yet (M96). Sign out everywhere only |
| P3-22 | 2,000 letters in the design's field, 4,000 in the contract | Two different fields: a request holds 2,000 (SB-05a), a message in the talk 4,000 (SB-05c) |
| P3-37 | Guides on the website | They are in the app's `docs/help` |
| P5-02 | Scanning at the door without a connection: yes in FL-25, no in C31 | No, until C31 has it |
| P5-04 | Members' pages at `/members` | Under the order and Your purchases (40-infra 2.5) |
| P6-03 | Country lists to be widened | The code holds wider lists already. Only switching on is left |
| P6-04 | A month's totals, but regions a week apart | Totals by month for each region from its own first day |

**Release 1, not finished on Dec 28:** P0-23 (the script that fills older pages, app#1676), P0-40 (the two database changes), P1-45 (the app's half: forgetting a buyer that BuildBase erased), P1-126a (Help, waits for the settings), P1-128 (the walk through everything).

**Custom work** is open on live pages since Dec 25 (the type `service` is active in production).
