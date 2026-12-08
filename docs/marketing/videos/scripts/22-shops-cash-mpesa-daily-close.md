# Cash, M-Pesa and a clean daily close

**For shops, minimarts and retail** · 4:39 · 22-shops-cash-mpesa-daily-close.mp4

Know where every shilling went: at the counter, in the drawer and on your M-Pesa statement.

**Who it is for:** Owners and managers of shops, minimarts, supermarkets, hardware stores, pharmacies, boutiques and other retail counters.

**Demo data:** Real ZapTill screens on demo data: Kijani Basket, a demo minimart with two branches.

**Claims left out:** Card payments are recorded on the POS (the amount and the card machine’s slip), not taken through ZapTill itself. The M-Pesa prompt is shown on the web POS.

## 1. Every payment, recorded right (0:06)

_Cash, M-Pesa and card, each counted where it belongs._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Cash: tap the note the customer hands you, and ZapTill works out the change. | Desktop POS: `minimarts/cashier-2-scan-sale` step 11 | ZapTill works out the change: KES 45. Count it out to the customer. |
| 2 | M-Pesa: the code from the customer’s message is saved with the sale. | Desktop POS: `minimarts/cashier-3-mpesa-split` step 2 | Ask to see the customer’s M-Pesa message. Type its code in “Reference”. |
| 3 | No M-Pesa code, no goods: a simple rule that stops fake messages. | Desktop POS: `minimarts/cashier-3-mpesa-split` step 3 | Never hand over the goods without an M-Pesa code, or a confirmation on the screen. |
| 4 | Or send the M-Pesa prompt to the customer’s phone… _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-5-mpesa` step 7 | Press “Send payment request”. The customer gets the M-Pesa prompt on their phone. |
| 5 | …and the payment shows as received, with its code, when they enter their PIN. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-5-mpesa` step 9 | The customer typed their M-Pesa PIN: “Payment received”. The POS records the M-Pesa code with the sale. |
| 6 | Part M-Pesa, part cash? Type the M-Pesa part… | Desktop POS: `minimarts/cashier-3-mpesa-split` step 9 | The customer sends KES 500 by M-Pesa. Type 500 in the M-Pesa line’s “Amount”. |
| 7 | …and both payments are saved on the one sale. | Desktop POS: `minimarts/cashier-3-mpesa-split` step 13 | “Payment successful”. Both payments are saved on the one sale. |
| 8 | You choose the ways to pay every POS offers, and add your own. _(Needs the online licence)_ | Web dashboard: `web/minimarts/settings-4-payments` step 3 | The ways to pay that every POS offers. Switched on: cash, M-Pesa, card, on account and Glovo. |

## 2. Money in and out of the drawer (0:58)

_Banking, change and small expenses, all on record._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Taking cash to the bank? Record a cash out, so the drawer still adds up. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-9-cash-out` step 2 | “Cash In” is money put into the drawer, like extra change; “Cash Out” is money taken out. Tap “Cash Out”. |
| 2 | Every cash in or out needs a reason. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-9-cash-out` step 4 | Say why. Every cash in or out needs a reason. |
| 3 | A cashier needs a manager’s PIN to take cash out. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-9-cash-out` step 5 | Click “Record”. As the owner you approve it yourself; a cashier needs a manager’s PIN for a cash out. |
| 4 | With a branch server, the manager sees every open drawer and what it should hold. | Branch server: `minimarts/server-4-cash-out` step 1 | “Drawers open now”: every drawer open at the branch, on any POS, with the cash it should hold. |

## 3. Close the shift (1:29)

_The cashier counts, ZapTill compares._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | End of shift: the orders, the sales by way of paying, and the cash expected. | Desktop POS: `minimarts/cashier-4-close-shift` step 1 | Your shift so far: the orders, the sales by each way of paying, and the cash that should be in the drawer. |
| 2 | The cashier counts the drawer, float included, and types it. | Desktop POS: `minimarts/cashier-4-close-shift` step 2 | Count all the cash in your drawer, the opening float included. Type it in “Counted cash in drawer”. |
| 3 | Then the M-Pesa total from the statement, and the card total from the slip. | Desktop POS: `minimarts/cashier-4-close-shift` step 4 | Type the M-Pesa total from the M-Pesa statement. |
| 4 | Green means it balances. Over or short, they write why. | Desktop POS: `minimarts/cashier-4-close-shift` step 5 | ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why. |
| 5 | The Z-report slip prints, and the shift waits for a manager. | Desktop POS: `minimarts/cashier-4-close-shift` step 6 | Press “Close shift & print Z-report”. Your Z-report slip prints. |

## 4. A manager checks (2:05)

_Counted again, by someone else._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | The manager counts every payment again. The cashier’s figure sits beside each box. | Desktop POS: `minimarts/manager-1-confirm-shift` step 3 | Count every payment yourself. The cashier’s figure is beside each box. |
| 2 | KES 50 less than the cashier said? The manager writes the reason. | Desktop POS: `minimarts/manager-1-confirm-shift` step 5 | Your count is KES 50 less than the cashier’s. Write the reason. |
| 3 | Confirmed by name, with the difference and the reason saved. | Desktop POS: `minimarts/manager-1-confirm-shift` step 9 | “Shift confirmed”. The cash difference and your reason are saved with the shift. |
| 4 | Closing the day: count first, then see what ZapTill expected. | Desktop POS: `minimarts/manager-3-close-day` step 3 | Only after counting, press “Show expected cash” to compare. |
| 5 | A variance of KES 0. If not, the notes say why. | Desktop POS: `minimarts/manager-3-close-day` step 4 | Your count matches what ZapTill expected: the variance is KES 0. If it is not, write why in “Notes”. |
| 6 | With a branch server, every POS closes its day together. | Branch server: `minimarts/server-5-close-branch` step 5 | Every POS closes its day with its confirmed counts, and starts the next day at its next sale. |

## 5. M-Pesa that matches (2:45)

_Your statement against your sales, line by line._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Payments to your Till number with no sale on them wait here, to be matched. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-10-mpesa` step 1 | Today 2 are waiting. A customer paid, but no cashier put the payment on a bill. |
| 2 | Load your M-Pesa statement: every M-Pesa sale is checked against it. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-10-mpesa` step 7 | It is read on this computer and checked line by line. 29 sales are “Matched”: their M-Pesa code is on the statement, for the same amount. |
| 3 | A sale with no money behind it stands out, so you know who to ask. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-10-mpesa` step 8 | “Sales with no money” is the one to chase: KW-12464, KES 120 by Mercy. Its code is not on the statement, so check it with the cashier. |

## 6. Customers who pay later (3:10)

_Sales on account, with a limit and a statement._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Each account customer has a limit, what they owe, and what they can still buy. _(Needs the online licence)_ | Web dashboard: `web/minimarts/customers-3-credit` step 4 | Each customer has a limit, what they owe, and what they can still buy on account. |
| 2 | A sale on account waits for a manager to confirm it. | Desktop POS: `minimarts/manager-11-credit-sales` step 3 | Grace Day Care took KES 3,450 on account, served by Kevin. It was done, so press “Confirm”. |
| 3 | The statement: every sale on account and every payment, with the balance after each. _(Needs the online licence)_ | Web dashboard: `web/minimarts/customers-3-credit` step 7 | The statement: every sale on account and every payment, with the balance after each. |
| 4 | They paid part by M-Pesa? Record it, and the balance drops. _(Needs the online licence)_ | Web dashboard: `web/minimarts/customers-5-repayment` step 8 | “Payment recorded”. Now they owe KES 16,550, and the payment is on their statement. |

## 7. The numbers, from anywhere (3:41)

_Daily, monthly, by cashier: ready for your accountant._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Today’s takings at every branch, live on your phone. _(Needs the online licence)_ | Web dashboard: `web/minimarts/start-2-cockpit` step 1 | “Revenue today” is everything sold so far today. The small line compares it with yesterday. |
| 2 | Cash, M-Pesa and card, ready to check against your drawer and statement. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-4-dsr` step 7 | “Payment methods” splits the money by cash, M-Pesa, card and the rest. Check it against your cash and your M-Pesa statement. |
| 3 | Any shift: what the cashier said, what the manager counted, and the difference. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-14-shift-reports` step 6 | For each payment method: what the cashier said, what the manager counted, what the POS recorded, and the difference. |
| 4 | The monthly pack: a line a day, with short days in red and the reason why. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-5-monthly-pack` step 3 | The difference shows in red, with the reason the manager wrote: here, Mercy was KES 650 short. |
| 5 | Download the whole month as one Excel file for your accountant. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-5-monthly-pack` step 8 | “Download Excel” saves the whole pack as one file for your accountant. |
| 6 | And each cashier’s sales, side by side. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-12-staff` step 2 | Each cashier’s orders, sales, average order and share of the total. |

## Recap: Every shilling accounted for

- Cash, M-Pesa and card recorded on every sale
- Cash out and expenses with a reason, and a PIN
- Shifts counted by the cashier and again by a manager
- Your M-Pesa statement checked against your sales
- Account customers with limits and statements
- Daily and monthly reports, ready for your accountant

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
