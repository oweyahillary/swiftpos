# The whole picture

**For every business** · 5:57 · 00-the-whole-picture.mp4

A point of sale for restaurants, shops and every counter in between, with your business in your pocket.

**Who it is for:** Any business owner in Kenya meeting ZapTill for the first time: restaurants, cafés, bars, shops, minimarts and more.

**Demo data:** Real ZapTill screens on demo data: Mama Lishe Grill (a restaurant) and Kijani Basket (a minimart).

**Claims left out:** Offline selling is stated as the product promise (and shown by the offline refund setting and Help’s “internet is down” guide), not filmed with the cable pulled.

## 1. One POS, any counter (0:06)

_A restaurant, a shop, a minimart: ZapTill is set up for the way you sell._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | A restaurant opens on its table map. Amber tables already have an order running. | Desktop POS: `hotels/tables-1-send-kitchen` step 0 | For guests eating in, the POS opens on the table map. An amber table already has an open order. |
| 2 | A shop opens on a quick scan-and-sell screen. The same ZapTill, set up for a shop. | Desktop POS: `minimarts/cashier-2-scan-sale` step 0 | Your shift is open. The sale builds up on the right as you add items. |
| 3 | Every cashier signs in with their own PIN, so each sale carries their name. | Desktop POS: `hotels/cashier-1-open-shift` step 0 | This is the PIN screen. Every cashier has their own PIN. Never use someone else’s. |
| 4 | They count the drawer and type the opening float. The shift starts on a known amount. | Desktop POS: `minimarts/cashier-1-open-shift` step 4 | Count the cash in the drawer and type it in “Opening float”. Type 0 if the drawer is empty. |
| 5 | A green “Shift open”: ready to sell. | Desktop POS: `minimarts/cashier-1-open-shift` step 7 | The top bar now shows a green “Shift open”. You are ready to sell. |

## 2. Sell fast: cash, M-Pesa, card (0:44)

_Every way your customers pay, on one sale._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Scan a barcode and the item is on the sale. No typing, no wrong prices. | Desktop POS: `minimarts/cashier-2-scan-sale` step 2 | Milk 1L, KES 120. Scan the next item: Maize Flour 2kg. |
| 2 | No barcode? Tap the item on the screen. Loose goods sell by weight. | Desktop POS: `minimarts/cashier-2-scan-sale` step 3 | No barcode? Tap the item on the screen. Tomatoes are sold by weight. |
| 3 | Type the weight from the scale, and ZapTill works out the price. | Desktop POS: `minimarts/cashier-2-scan-sale` step 5 | ZapTill works out the amount: 1.25 kg at KES 120 a kilo is KES 150. |
| 4 | Paying cash? Tap the note the customer hands you… | Desktop POS: `minimarts/cashier-2-scan-sale` step 10 | The customer hands you KES 500. Tap 500 under “Tendered”. |
| 5 | …and ZapTill works out the change. No mental maths at a busy counter. | Desktop POS: `minimarts/cashier-2-scan-sale` step 11 | ZapTill works out the change: KES 45. Count it out to the customer. |
| 6 | M-Pesa? The code from the customer’s message is saved with the sale. | Desktop POS: `hotels/cashier-3-mpesa-split` step 2 | Ask to see the customer’s M-Pesa message. Type its code in “Reference”. |
| 7 | Or send the M-Pesa prompt straight to the customer’s phone. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-5-mpesa` step 7 | Press “Send payment request”. The customer gets the M-Pesa prompt on their phone. |
| 8 | They type their PIN, and the payment shows as received, with its code. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-5-mpesa` step 9 | The customer typed their M-Pesa PIN: “Payment received”. The POS records the M-Pesa code with the sale. |
| 9 | Part M-Pesa, part cash? Split the payment on the one sale. | Desktop POS: `hotels/cashier-3-mpesa-split` step 9 | The customer sends KES 1,000 by M-Pesa. Type 1000 in the M-Pesa line’s “Amount”. |
| 10 | A table can split its bill evenly, or each guest pays for what they had. | Desktop POS: `hotels/tables-4-bill-split` step 4 | “Evenly” shares the bill between the people. “By item” lets each guest pay for what they had. |

## 3. Keeps selling offline (1:52)

_The internet drops. Your counter does not stop._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | ZapTill runs on the computer at your counter. When the internet drops, you keep selling. | Desktop POS: `hotels/cashier-2-cash-sale` step 3 | Each item goes on the order on the right. The total is at the bottom. |
| 2 | You even choose which payments may be refunded while a POS is offline. | Desktop POS: `hotels/manager-16-settings` step 4 | Which payments can be refunded while the POS is offline. |
| 3 | Several POS in one branch? A branch server on your own network joins them: each one’s sales, side by side. | Branch server: `hotels/server-2-every-pos` step 2 | “By POS”: each POS’s sales today, side by side. |
| 4 | And every shift on every POS, in one list on the server. | Branch server: `hotels/server-2-every-pos` step 3 | “Shift report — today”: every shift on every POS, with its sales, expected cash, the count and its status. |

## 4. Shifts that add up (2:25)

_Every shilling counted, by the cashier and again by a manager._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | At the end of a shift, ZapTill shows the sales and the cash the drawer should hold. | Desktop POS: `hotels/cashier-4-close-shift` step 1 | Your shift so far: the orders, the sales by each way of paying, and the cash that should be in the drawer. |
| 2 | The cashier counts the drawer and types what is there. | Desktop POS: `hotels/cashier-4-close-shift` step 2 | Count all the cash in your drawer, the opening float included. Type it in “Counted cash in drawer”. |
| 3 | Green means it balances. Over or short, they write why. | Desktop POS: `hotels/cashier-4-close-shift` step 5 | ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why. |
| 4 | Then a manager counts again. The cashier’s figure sits beside each box. | Desktop POS: `hotels/manager-1-confirm-shift` step 3 | Count every payment yourself. The cashier’s figure is beside each box. |
| 5 | Confirmed. Any difference, and its reason, is saved with the shift. | Desktop POS: `hotels/manager-1-confirm-shift` step 9 | “Shift confirmed”. The cash difference and your reason are saved with the shift. |
| 6 | At closing, the manager’s count is checked against what ZapTill expected. | Desktop POS: `hotels/manager-3-close-day` step 4 | Your count matches what ZapTill expected: the variance is KES 0. If it is not, write why in “Notes”. |
| 7 | Day closed. Tomorrow starts on a clean count. | Desktop POS: `hotels/manager-3-close-day` step 6 | “Day closed”. The day’s count is saved. A shift opened later today starts a new count. |

## 5. You stay in control (3:11)

_Each person can do only what you allow._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Voiding a paid sale needs a manager’s PIN, and it is saved with the void. | Desktop POS: `hotels/manager-2-void-refund` step 6 | The sale was paid, so a manager PIN is needed. It is saved with the void. |
| 2 | Discounts given by hand are capped at the limit you set. | Desktop POS: `hotels/manager-6-discount` step 8 | The POS caps a discount at the business’s limit, here 20%. |
| 3 | Roles decide what each person may do. You tick the permissions. _(Needs the online licence)_ | Web dashboard: `web/hotels/staff-2-roles` step 6 | Ticked: what cashiers may do now. Selling, and applying the discounts you set up. |
| 4 | The Watch list spots the unusual: one cashier voided 3 paid orders yesterday. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-3-watch-list` step 2 | Here, Otieno voided 3 paid orders yesterday at Ngong Road, more than anyone else. |
| 5 | Each one is a reason to take a look, never an accusation. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-3-watch-list` step 1 | The most important comes first. Each is a reason to take a look, not proof that anything is wrong. |

## 6. Products and stock (3:47)

_Set up once on the web, sold at every POS._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Add a product with its barcode. Every POS finds it when it is scanned. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-3-add-product` step 8 | Scan the barcode on the pack with your barcode scanner, or type it. The POS then finds the product when it is scanned. |
| 2 | Change a price once, and every branch sells at the new one. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-5-price` step 7 | The new price is in the list, for every branch. Each POS sells at it after its next refresh. |
| 3 | Each sale lowers the stock. Items running low are flagged in time to reorder. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-13-stock-levels` step 2 | Cooking Oil 1L: only 3 left, below its line of 6. That is “Critical”. |
| 4 | Receive a delivery against your order, even when only part of it came. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-13-receive` step 7 | Only 12 kg of beef came. Type 12; the rest stays on order. |
| 5 | Move stock between branches, and count what arrives. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-15-transfers` step 2 | TR-0039 is on its way from the Thika Road branch: 12 Cooking Oil and 24 Fresh Milk. |

## 7. Your business, from anywhere (4:24)

_The web dashboard: every branch, live, on your phone or computer._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | The web dashboard opens on today, at every branch. It refreshes by itself. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 0 | The Cockpit is the first page you see. It shows today at every branch, and refreshes by itself every minute. |
| 2 | Who is selling right now, for how long, and the float they started with. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 4 | “Open shifts” lists the cashiers selling right now, how long they have been on and their opening float. |
| 3 | Pick one branch to see its sales, its shifts and its stock alone. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-4-branch` step 3 | Now every page shows Westlands alone: its sales, its open shifts and its stock. |
| 4 | Reports: everything collected, the tax in it, and your net sales. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-4-dsr` step 5 | “Total collected” is all the money taken, VAT included. Next to it, the tax in it, and the net sales after tax. |
| 5 | Check your M-Pesa statement against the POS sales, line by line. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-10-mpesa` step 7 | It is read on this computer and checked line by line. 9 sales are “Matched”: their M-Pesa code is on the statement, for the same amount. |
| 6 | A sale with no money behind it stands out, so you know what to ask. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-10-mpesa` step 8 | “Sales with no money” is the one to chase: NG-10693, KES 2,850 by Wanjiru. Its code is not on the statement, so check it with the cashier. |
| 7 | Analytics turns your figures into things to do, with what each could be worth. _(Analytics add-on)_ | Web dashboard: `web/hotels/reports-1-analytics` step 3 | “Do this next” turns the figures into things to do. Each card says what it found, and what it could be worth a month. |
| 8 | Month end? Download the whole month as one Excel file for your accountant. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-5-monthly-pack` step 8 | “Download Excel” saves the whole pack as one file for your accountant. |

## 8. Help when you need it (5:20)

_Clear steps on screen, and real people on the phone._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Help shows what to do when the internet is down, M-Pesa will not confirm or a printer stops. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-7-help` step 2 | Below, what to do when something goes wrong: the internet is down, M-Pesa is not confirming, the printer will not print. |
| 2 | And our support numbers, to call or WhatsApp when you still need a hand. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-7-help` step 6 | “Call for help” at the top gives the support numbers, to call or WhatsApp when you still need help. “Back” returns to the dashboard. |

## Recap: One system for the whole business

- A POS set up for your kind of business, with a PIN for every cashier
- Cash, M-Pesa and card, split any way, with the change worked out
- Keeps selling when the internet drops
- Shifts counted twice, days closed on a clean count
- Stock, reports and every branch on the web dashboard

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
