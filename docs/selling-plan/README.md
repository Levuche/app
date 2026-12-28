# The selling plan

The plan for selling on Levuche: what buyers, sellers and Levuche's team see and do, and how it is built. It was written on December 25, 2026 and holds 284 packages. Every package has a ticket.

## Where to start

1. A list starts when the owner says go on it. The lists stand on #183, the buyer portal is #1688, the first release #1580. New tickets carry the label `waits for a go`.
2. Read the ticket, then its package in [70-work.md](70-work.md), then the parts it names in the other files.
3. Where two files disagree, [00-master.md](00-master.md) wins, then [80-corrections.md](80-corrections.md), then the rest.
4. The code may have moved on since December 25. Where the plan and the code differ, look at the code first and say so on the ticket.

## The files

| File | What it holds |
|---|---|
| [00-master.md](00-master.md) | The decisions, the words, the owner's open points |
| [10-screens-buyer.md](10-screens-buyer.md) | Every screen a buyer sees (SB) |
| [11-screens-seller.md](11-screens-seller.md) | Every screen a seller sees (SS) |
| [12-flows.md](12-flows.md) | Every flow from start to end (FL) |
| [20-design.md](20-design.md) | Colours, parts, sizes, icons |
| [30-api.md](30-api.md) | The calls and what they answer (C) |
| [31-data.md](31-data.md) | What is stored, where and for how long |
| [40-infra.md](40-infra.md) | Workers, domains, keys, backups, what to do when something breaks |
| [50-messages.md](50-messages.md) | Every email, notice and text |
| [60-tests.md](60-tests.md) | The checks (T) |
| [70-work.md](70-work.md) | The packages (P), in build order |
| [80-corrections.md](80-corrections.md) | Where two files disagree, and what holds |

## What isn't here

Where a line says "Details are with the team", ask the team before you build that part. Never add a key, a person's details, an incident or a way to abuse something to these files: this repository is public. Report a security problem as [SECURITY.md](../../SECURITY.md) says, not in an issue.

The files also name notes from the research and the reviews (`research/`, `reviews/`). Those aren't part of this folder, and nothing depends on them.

## Every package and its ticket

| Package | What | Ticket |
|---|---|---|
| P0-01 | The status page keeps its own address, and a nightly check reads our DNS and the end dates of our names | #1537 |
| P0-02 | A button that sends a test alert | #1538 |
| P0-03 | Every money screen asks for the owner or an admin | #438 |
| P0-04 | Selling permissions of a workspace role come only from what was saved for it | #1557 |
| P0-05 | Fans' payout addresses and the owner's bank screens are answered only to who needs them | #1558 |
| P0-06 | A deleted site that sold is never erased by the nightly clean-up | #1539 |
| P0-07 | A script that ends every sign-in of one organization once | #1559 |
| P0-08 | Scripts on a database run from one workflow, dry unless told otherwise | #1543 |
| P0-09 | A switch that pauses every write and keeps every page readable | #1779 |
| P0-10 | The health pages say which build runs, which key is used and which jobs are late | #1780 |
| P0-11 | Buying uses a key of its own | #1815 |
| P0-12 | Checkout calls have their own limit, apart from the server's other calls | #1752 |
| P0-13 | Checkout starts are counted per seller and per visitor | #1753 |
| P0-14 | Over the limit a buyer proves they are a person, and their form is kept | #1816 |
| P0-15 | Order links are signed by a ring of keys, and every link ever sent keeps working | #1725 |
| P0-16 | Order links of both lengths open | #1817 |
| P0-17 | Email templates can leave a line out or repeat one | #1561 |
| P0-18 | An email template is saved whole, or not at all | #1706 |
| P0-19 | A saved Slack address is never answered back by the console connection | #1560 |
| P0-20 | The bank screens and the fans list say who may see what | #1540 |
| P0-21 | More names are kept for Levuche's own addresses | #1544 |
| P0-22 | Switches stand in the wrangler files, the same in every Worker | #1818 |
| P0-23 | Each site remembers its seller and its first order | #1547 |
| P0-24 | Selling rows are read and written through one door | #1548 |
| P0-25 | The backup says when it saved nothing, and somebody watches how the database grows | #1546 |
| P0-26 | Every text a person agreed to is saved before anyone can agree to it | #1550 |
| P0-27 | Finished work a creator delivered is copied every night | #1781 |
| P0-28 | One file of colours for BuildBase's parts, for app and website | #1828 |
| P0-29 | Buttons, badges, links and form errors on creators' pages pass contrast and touch size | #1767 |
| P0-30 | The purchases list and the "can't show this" page know every kind | #1768 |
| P0-31 | One way to write a date for a buyer | #1732 |
| P0-32 | The dashboard's parts draw without Next | #1733 |
| P0-33 | Pages with no creator look use Levuche's own, and dark mode shows every line | #1829 |
| P0-34 | Contrast notes advise in the editor and never stop a publish | #1890 |
| P0-35 | One file for every status, one for the parts of an order, and words split by screen | #1734 |
| P0-36 | Tests look at every buyer and selling page in light, dark and automatic looks | #1891 |
| P0-37 | levuche.com takes the shared colours and the same kit version | #1892 |
| P0-38 | The shared skill says which rules are for levuche.com and which for the app | #1893 |
| P0-39 | Phase 0 is checked, step by step, on dev and live | #1894 |
| P0-40 | Selling rows name their seller, in one step and with selling on | #1549 |
| P0-41 | An order's link starts at levuche.com and leads to the order page | #1541 |
| P0-42 | Each workflow gets a Cloudflare key of its own, for one environment | #1542 |
| P1-01a | The fields and settings Release 1 needs, all switched off | #1563 |
| P1-01b | The rest of the fields and settings of phase 1, switched off | #1693 |
| P1-02 | Every order keeps its short number, and the lists have their indexes | #1699 |
| P1-03 | Every selling call asks for the seller in one place | #1711 |
| P1-04 | A trail of what happened to money and orders that never ends | #1564 |
| P1-05 | A notice is claimed once, and an event that got lost goes again under the same id | #1571 |
| P1-06 | What only Levuche's staff may do has a right of its own | #1700 |
| P1-07a | The server can read who sells on a site | #1562 |
| P1-07b | The server can pause and resume a seller, and read the fee rule | #1712 |
| P1-08 | Some shop names wait for a person | #1808 |
| P1-09a | An order carries where it was bought, and gives its link to the server | #1567 |
| P1-09b | The server can ask what changed on orders since a moment | #1743 |
| P1-10 | Calls a guest makes by order link are counted per person | #1723 |
| P1-11 | Held places have a limit | #1754 |
| P1-12 | Every order keeps the buyer's country and who owes the tax | #1565 |
| P1-13 | An order remembers who sold it, by name and address | #1566 |
| P1-14 | The sender knows who a mail is from, where a reply goes and what a stranger typed | #1694 |
| P1-15 | Receipts go first when the day's emails run short | #1819 |
| P1-16 | The receipt and the order page know how it was paid, by when it ships and whom to write to | #1695 |
| P1-17 | A receipt's link shows less after a day, and the invoice goes by email | #1724 |
| P1-18 | The address buyers write to is confirmed by a code | #1708 |
| P1-19a | A receipt can be sent again to the same address, and the SDK knows it | #1578 |
| P1-19b | A buyer can ask for the receipt by its link, and everyone sees whether it arrived | #1726 |
| P1-20 | An order's link can be replaced | #1727 |
| P1-21 | A site's own team can't pay on its own site | #1805 |
| P1-22 | A seller finds any order by name, state, product or date, and exports all of them | #1728 |
| P1-23 | A staff look at an order is logged before it is answered | #1809 |
| P1-24 | Money and the bank ask for a person, not an agent | #1568 |
| P1-25 | A refund can't be sent twice, and says when the money really went | #1573 |
| P1-26 | A refund that fails is not forgotten | #1574 |
| P1-27 | The buyer hears about a refund once, from one email | #1576 |
| P1-28 | Each bank dispute is a row of its own, for each order it touches | #1709 |
| P1-29 | A seller reads a dispute: its day, the facts to copy, a PDF | #1749 |
| P1-30 | A lost dispute gives the fee back, and a closed seller still opens Stripe's screens | #1710 |
| P1-31 | What is still open at a seller, counted in one place | #1713 |
| P1-32 | A seller who sold can close, and can undo it for 30 days | #1714 |
| P1-33 | A close never forgets money it owes | #1715 |
| P1-34 | The hourly pass ends closings on their day and reads every seller, closed ones too | #1716 |
| P1-35a | A site or workspace that sold can't be deleted, and says why | #1569 |
| P1-35b | Deleting a workspace that sold closes it instead | #1717 |
| P1-36 | An owner may leave when no buyer waits for anything | #1718 |
| P1-37 | A buyer who leaves stops paying, and hears what stands in the way | #1719 |
| P1-38 | A seller says a parcel will be late, and the buyer chooses | #1696 |
| P1-39 | A second or long delay that nobody answers sends the money back | #1697 |
| P1-40 | A parcel can be mended: a wrong number, sent by mistake, come back | #1698 |
| P1-41 | A to-do nobody can do may be put away, without changing a total | #1729 |
| P1-42 | The rest of a deposit is charged when the work is there | #1730 |
| P1-43 | Sellers near the numbers for large sellers are counted | #1701 |
| P1-44 | An erased buyer is gone everywhere | #1570 |
| P1-45 | Our side is told when a buyer was erased, and forgets them too | #1572 |
| P1-46 | An agent can read and draft, never press what moves money or closes a site | #1762 |
| P1-47a | A seller hears of a sale, a refund that failed and a bank dispute, once each | #1577 |
| P1-47b | Each person chooses their selling emails, and our own side asks who reads them | #1702 |
| P1-48 | Busy days bring one sum, and each person has their own choices | #1703 |
| P1-49 | Emails for a parcel to send, to the seller | #1704 |
| P1-50 | Emails for a call and a refund, to the seller | #1720 |
| P1-51 | Emails for a dispute, a payout and what Stripe needs, to the seller | #1812 |
| P1-52 | A buyer gets everything back when the seller moved the call | #1721 |
| P1-53 | A changed meeting link reaches whoever has a call soon | #1755 |
| P1-54 | SDK release: closing, disputes, notices and what a person may do | #1722 |
| P1-55 | SDK release: refunds, parcels, links, deposits and search | #1731 |
| P1-56 | SDK release: product form, Stripe frames in dark, and the delete-account list | #1800 |
| P1-57 | One email shell, a list of every template, and the checks that read it | #1705 |
| P1-58 | The words of phase 1's emails to buyers | #1707 |
| P1-59a | The words of Release 1's six emails | #1551 |
| P1-59b | The words of phase 1's other emails to sellers and to our team | #1782 |
| P1-60 | Order page parts: what was paid, a day to act by, help, one line of news | #1769 |
| P1-61 | A form's errors are found by everyone, and "sold out" is said before the press | #1806 |
| P1-62 | The dashboard's new parts: timeline, deadline, money lines, open items, steps | #1735 |
| P1-64 | An email stop belongs to the seller, whatever the site's address | #1861 |
| P1-65 | At 3 GB: the selling tables get a database of their own | #1917 |
| P1-66 | Every order knows its page, its version and the texts agreed to | #1552 |
| P1-67 | A seller's policy is kept as it was at the first order that showed it | #1798 |
| P1-68 | BuildBase's events are kept once, and our own notices have one row each | #443 |
| P1-69 | An hourly job finds what an event missed | #1744 |
| P1-70 | The hourly job also keeps closings, contacts and erasures in step | #1745 |
| P1-71 | A site can carry the day it closed, and the database holds the rule | #1746 |
| P1-72 | Closing a site: our side of the press, the undo and the end | #1747 |
| P1-73 | The nightly clean-up asks before it removes a deleted site | #1799 |
| P1-74 | Selling screens stay open when a site can't sell, and the menu says its real names | #1736 |
| P1-75 | Selling's screens fit beside two menus | #1737 |
| P1-76 | One order has a page of its own | #1738 |
| P1-77 | An order's call and its custom work stand on its page | #1756 |
| P1-78 | Parcels on the order page: send, mend, send again, say it's late | #1739 |
| P1-79 | Refunding from the order page says what happens before and after | #1813 |
| P1-80 | Orders can be searched, filtered and exported past the first thousand | #1820 |
| P1-81 | A live product that stops selling is noticed and told | #1821 |
| P1-82a | Who sells is asked once, before the first sale, and stands on the order | #1554 |
| P1-82b | The address buyers write to is confirmed, and a corrected one shows on old orders | #1822 |
| P1-83 | "To do" on the site's home and in Selling | #1823 |
| P1-84 | The screens to close a site, and a closing site in the dashboard | #1748 |
| P1-85 | Deleting an account that sells shows what is in the way | #1801 |
| P1-86 | A bank dispute has a screen: the date, the facts, and where to answer | #1750 |
| P1-87 | Payouts, bank account and documents say what Stripe needs, in both themes | #1831 |
| P1-88 | Each person chooses which selling emails they get | #1824 |
| P1-89 | Start selling: country first, and steps that never lose their place | #1838 |
| P1-90 | Products say one state in one word, and one Save saves | #1832 |
| P1-91 | Start selling, the second half: who sells, policies, first product, on the site | #187 |
| P1-92 | The editor's sale card, "what buyers see" and Publish use the same words | #189 |
| P1-93 | Service orders: a list of its own, and its emails from templates | #395 |
| P1-94 | Bookings drawn with our own parts, with move, cancel and who came | #1757 |
| P1-95 | Small repairs in tax, shipping, emails to buyers and affiliates | #352 |
| P1-96 | The dashboard in light, dark, or as the device says | #1830 |
| P1-97 | One button family, one date style, one way to say an error | #1833 |
| P1-98 | One caller for everything a buyer does by link | #1740 |
| P1-99 | The order link works for ever: every action at levuche.page, for sites open or gone | #1741 |
| P1-100 | Order pages, sign-in and Your purchases stand on Levuche's own addresses | #1545 |
| P1-101 | Files, invoices and finished work open by link and count once | #1825 |
| P1-102 | The order page shows what was bought, how it was paid and who sold it | #191 |
| P1-103 | A failed refund and an early warning can be put away | #1814 |
| P1-104 | The rest of a deposit: charge at delivery, and a day named to both | #1783 |
| P1-105 | Get help on the order page, the receipt again, and what to do when none came | #1770 |
| P1-106 | "It will be late": the buyer waits, or cancels and is paid back | #1742 |
| P1-107 | Get a new order link | #1834 |
| P1-108 | Two lines for bad days: emails are slow, orders are being put back | #1826 |
| P1-109 | A buyer reads the policy as it was the day they bought | #1835 |
| P1-110 | Canceling or moving a call says what comes back | #1758 |
| P1-111a | One press on Buy makes one order, and a free thing is claimed once | #1279 |
| P1-111b | At the till: held places, the team's own purchase, and a country for free things | #1807 |
| P1-112 | Every refusal at the till says why and keeps what was typed | #1280 |
| P1-113 | Picking a time, and getting something free, in two honest steps | #1759 |
| P1-114 | "Check your email" can send it again, and a second claim finds the first | #1836 |
| P1-115 | Drawn pages for errors and for sites that are offline, closing or closed | #1802 |
| P1-116 | Emails Levuche writes in code share one shell | #1803 |
| P1-117 | Everyone who must know that a site closes is told once | #1804 |
| P1-118 | Sign-in at one seller, "Your purchases" there, and the program page, with honest words | #381 |
| P1-119 | Reports take "I paid and didn't get it", and stopping emails holds for the seller | #1827 |
| P1-120 | Joining a program: a way on without an email, a footer, and the PayPal box while money is owed | #1837 |
| P1-121 | A change of terms is told in time and asked for | #1839 |
| P1-122 | With new terms open, everything that doesn't sell can still be published | #1840 |
| P1-123 | Buy, order and purchases pages speak the page's language where the words exist | #1343 |
| P1-124 | Levuche's team can find and open one order, with a reason that is written down first | #1810 |
| P1-125 | Levuche's team: closings that wait, shop names, paused sellers, payments that fit nothing | #1811 |
| P1-126a | What Release 1 changed is true on levuche.com and in Help | #1555 |
| P1-126b | Fees, Buying from a creator, Privacy and the help guides say what is true now | #1751 |
| P1-127 | Phase 1 is checked end to end on dev and live | #356 |
| P1-128 | Release 1 is checked on dev and live | #1556 |
| P1-129 | The same site gets a new seller: a new country, a new business, or back after closing | #1897 |
| P1-130 | Staff's yes to a new seller, and Start selling once more | #1898 |
| P1-131 | The dashboard takes the SDK version of Release 1 | #1553 |
| P2-01 | A sign-in can carry how far it reaches | #1845 |
| P2-02 | A buyer's sign-in can't open anything of a creator | #1846 |
| P2-03 | Many buyers behind one address aren't taken for one | #1847 |
| P2-04 | The hosted sign-in asks whose account this is | #1848 |
| P2-05 | A person lists what they bought from every seller, with search and filters | #1849 |
| P2-06 | All earnings of a fan in one answer | #1852 |
| P2-07 | One PayPal address per person, confirmed by its own inbox | #1853 |
| P2-08 | Payouts go to the person's one address | #1854 |
| P2-09 | A fan gives a country and a legal name before the first payment | #1855 |
| P2-10 | Fans' money is counted against its own balance every day | #1874 |
| P2-11 | A fan hears about joining, earning, being paid and being stopped | #1856 |
| P2-12 | A seller can let a fan back, a decision is told, and a pause says why | #1857 |
| P2-13 | A buyer can delete their account, and every order in the way is named | #1850 |
| P2-14 | A small balance never keeps an account | #1858 |
| P2-15 | A copy of everything a buyer has, ready within the hour | #1851 |
| P2-16 | SDK release for the buyer side | #1859 |
| P2-17 | Words of the fan and account emails, and the buyer site's pictures | #1860 |
| P2-18 | Who is signed in, first half: the kit and a question the website may ask | #1841 |
| P2-19 | levuche.com asks the app who is signed in | #1842 |
| P2-20 | Who is signed in, second half | #1843 |
| P2-21 | The sites Worker tells the buyer site about sellers, and stops their news | #1862 |
| P2-22 | Signing out everywhere covers every store | #1863 |
| P2-23 | A fan agrees once for every program under the same terms | #1875 |
| P2-24 | A new Worker for buyers, deployed and shut | #1864 |
| P2-25 | The buyer site's one route table and its one caller | #1865 |
| P2-26 | Signing in on the buyer site | #1866 |
| P2-27 | Signing out of the buyer site, here or everywhere | #1867 |
| P2-28 | "Your purchases" from every seller in one list | #1868 |
| P2-29 | The sellers a person bought from | #1899 |
| P2-30 | Earnings from every program, and their history | #1872 |
| P2-31 | New terms for fans are read and agreed on the buyer site | #1876 |
| P2-32 | One PayPal address for all programs, and who is paid | #1877 |
| P2-33 | Account: name, devices, news from sellers, light or dark | #1869 |
| P2-34 | Deleting the account, or getting a copy of everything | #1870 |
| P2-35 | One rule for every form of the dashboard | #1844 |
| P2-36 | A buyer who lands in the dashboard is shown the way, and every page links to the buyer site | #1873 |
| P2-37 | Sellers see their fans, let someone back and invite | #1025 |
| P2-38 | A fan is told of new terms, and paused only 30 days after them | #1023 |
| P2-39 | Help for buyers and fans, and the privacy page for one account over many sites | #1027 |
| P2-40 | Phase 2 is checked on dev and live, buyer site and first payments | #1028 |
| P3-01 | A guest's orders, messages and returns move together when they get an account | #1760 |
| P3-02 | A guest can write on their order by its link | #1761 |
| P3-03 | A shop helper sees orders without totals and answers buyers without touching money | #1763 |
| P3-04 | A buyer can ask for a refund, a return, a cancel or help, in one place | #1764 |
| P3-05 | Changing one's mind about a request, and being told | #1771 |
| P3-06 | A seller's yes is one call that does it, and can be tried again | #1765 |
| P3-07 | Sending something back, with who pays said before | #1772 |
| P3-08 | A seller asks back, says no in words, and notes for the team stay with the team | #1773 |
| P3-09 | The seven days run, stop and end as promised | #1774 |
| P3-10 | Levuche can ask both sides and decide | #1775 |
| P3-11 | Each step of a request sends its one email | #1786 |
| P3-12 | New links to all orders at once | #1787 |
| P3-13 | A wrongly typed address is corrected after both inboxes had their say | #1788 |
| P3-14 | An address that was moved can be put back for 30 days | #1789 |
| P3-15 | A seller has a list of their buyers | #1790 |
| P3-16 | A seller can block a buyer, and an export of buyers is told | #1791 |
| P3-17 | A seller missed the call, and the buyer chooses | #1766 |
| P3-18 | SDK release for requests, messages, buyers and the helper | #1792 |
| P3-19 | Words of phase 3's emails and two boards | #1878 |
| P3-20 | Creator-page parts to ask and answer, with no script | #1776 |
| P3-21 | Creator-page parts to write and send files, with no script | #1879 |
| P3-22 | The dashboard's parts for a request, a talk and files | #1793 |
| P3-23 | Buyers' files are passed on piece by piece | #1777 |
| P3-24 | Get help on the order page: ask, and see where it stands | #403 |
| P3-25 | Messages on the order page, with files, by link | #1880 |
| P3-26 | Correct a mistyped address on the order page | #1887 |
| P3-27 | You missed the call: a new time or the money, on the order page | #1778 |
| P3-28 | Requests and messages of every seller on the buyer site | #1881 |
| P3-29 | New links to all your orders, from the buyer site | #1888 |
| P3-30 | An Inbox in Selling, soonest first | #1882 |
| P3-31 | Answering a request: yes, a question, or no with words | #1883 |
| P3-32 | The seller's half of returns, and Levuche's question | #1884 |
| P3-33 | Buyers: a list, one person, their orders, and an export that is told | #1794 |
| P3-34 | Shop helper in the team, with a dashboard that fits | #442 |
| P3-35 | Levuche's team sees a request that reached it, asks and decides | #1885 |
| P3-36 | An order's link is asked for when it is needed | #1784 |
| P3-37 | Help and terms for asking, answering and blocking | #1886 |
| P3-38 | Phase 3 is checked on dev and live | #1889 |
| P4-01 | A person can have a second email | #1900 |
| P4-02 | Signing in works with either address, and old orders come home | #1901 |
| P4-03 | One membership a person in a workspace | #1895 |
| P4-04 | A workspace can have a seller after a seller | #1896 |
| P4-05 | An owner offers a site, and the other person says yes | #1902 |
| P4-06 | Handing over runs in seven steps that can stop anywhere | #1903 |
| P4-07 | SDK release for emails and handover | #1904 |
| P4-08 | Words of the second email and handover emails | #1905 |
| P4-09 | One tap from the buyer site into a seller's own address | #1906 |
| P4-10 | Add, confirm and remove an email on the buyer site | #1907 |
| P4-11 | The screens of a handover, for both sides | #578 |
| P4-12 | After a handover each seller sees their own, and buyers find their orders | #1908 |
| P4-13 | Phase 4 is checked on dev and live | #1909 |
| P5-01 | Tickets: a code for each guest, checked in once | #1795 |
| P5-02 | Sell a ticket, show it, check people in | #1796 |
| P5-03 | Memberships: guests manage their own, sellers end one, renewals are told | #1785 |
| P5-04 | Join, change and leave a membership; pages for members only | #1797 |
| P5-05 | Courses: lessons that open in order, video by a short link | #1910 |
| P5-06 | Make, sell and follow a course | #1911 |
| P5-07 | Each new type is checked on dev and live, one at a time | #1912 |
| P6-01 | Invoices, credit notes and tax totals a tax office accepts | #1913 |
| P6-02 | The right to withdraw, as its own kind of request | #1914 |
| P6-03 | Open one region: prices with tax, currency, button, country list | #1915 |
| P6-04 | Each region is checked with the adviser before the next | #1916 |
