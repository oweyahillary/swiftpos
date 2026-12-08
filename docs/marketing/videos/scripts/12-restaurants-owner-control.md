# Run your restaurant from anywhere

**For restaurants, cafés and bars** · 4:32 · 12-restaurants-owner-control.mp4

Cash that adds up, mistakes you can see, and the whole business on your phone.

**Who it is for:** Restaurant, café and bar owners, partners and managers: anyone who answers for the money and the stock.

**Demo data:** Real ZapTill screens on demo data: Mama Lishe Grill, a demo restaurant with two branches.

**Claims left out:** Recipes and ingredient stock, food cost and the dashboard need the online licence; Analytics is an add-on. All are labelled on screen.

## 1. Every shift counted twice (0:06)

_The cashier counts, a manager checks._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | At the end of a shift, ZapTill shows the sales and the cash the drawer should hold. | Desktop POS: `hotels/cashier-4-close-shift` step 1 | Your shift so far: the orders, the sales by each way of paying, and the cash that should be in the drawer. |
| 2 | The cashier types the cash, the card slip total and the M-Pesa total. | Desktop POS: `hotels/cashier-4-close-shift` step 3 | Type the card total from the card machine’s end-of-day slip. |
| 3 | Green means it balances. Over or short, they must say why. | Desktop POS: `hotels/cashier-4-close-shift` step 5 | ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why. |
| 4 | A manager counts every payment again. The cashier’s figure sits beside each box. | Desktop POS: `hotels/manager-1-confirm-shift` step 3 | Count every payment yourself. The cashier’s figure is beside each box. |
| 5 | KES 50 short? The manager writes the reason. | Desktop POS: `hotels/manager-1-confirm-shift` step 5 | Your count is KES 50 less than the cashier’s. Write the reason. |
| 6 | Confirmed by name, with the time, the difference and the reason. | Desktop POS: `hotels/manager-1-confirm-shift` step 9 | “Shift confirmed”. The cash difference and your reason are saved with the shift. |
| 7 | Closing the day, the manager counts first, and only then sees what was expected. | Desktop POS: `hotels/manager-3-close-day` step 3 | Only after counting, press “Show expected cash” to compare. |
| 8 | Day closed. Nothing carries over into tomorrow. | Desktop POS: `hotels/manager-3-close-day` step 6 | “Day closed”. The day’s count is saved. A shift opened later today starts a new count. |

## 2. Mistakes in the open (0:59)

_Voids, refunds and changes always have a name and a reason._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | A void needs a reason… | Desktop POS: `hotels/manager-2-void-refund` step 5 | Choose why: “Wrong items ordered”. |
| 2 | …and a manager’s PIN once the sale is paid. | Desktop POS: `hotels/manager-2-void-refund` step 6 | The sale was paid, so a manager PIN is needed. It is saved with the void. |
| 3 | Every void: the order, who did it, who approved it, the reason and the time. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-9-voids-refunds` step 4 | The log gives each void: the order, who voided it, who approved it, the reason and the time. |
| 4 | A price changed on a POS waits for you: keep yours, or take the new one. _(Needs the online licence)_ | Web dashboard: `web/hotels/money-5-approvals` step 2 | Achieng changed the price of Chips Masala on a POS to KES 330. The dashboard has KES 300. |
| 5 | The Watch list flags the unusual, like one cashier voiding 3 paid orders in a day. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-3-watch-list` step 2 | Here, Otieno voided 3 paid orders yesterday at Ngong Road, more than anyone else. |
| 6 | Any shift: what the cashier said, what the manager counted, and the difference. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-14-shift-reports` step 6 | For each payment method: what the cashier said, what the manager counted, what the POS recorded, and the difference. |

## 3. Your business on your phone (1:42)

_The web dashboard, live, for every branch._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Sign in from any web browser: a computer, a tablet or your phone. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-1-sign-in` step 0 | The ZapTill dashboard runs in any web browser, on a computer, tablet or phone. This is the sign-in page. |
| 2 | Revenue today, compared with yesterday, refreshed every minute. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 1 | “Revenue today” is everything sold so far today. The small line compares it with yesterday. |
| 3 | Who is on shift right now, for how long, and their opening float. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 4 | “Open shifts” lists the cashiers selling right now, how long they have been on and their opening float. |
| 4 | How much came in by M-Pesa, and its share of the day. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 3 | “M-Pesa” is how much came in by M-Pesa, and its share of the day. |
| 5 | Two branches? See them together, or one at a time. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-4-branch` step 3 | Now every page shows Westlands alone: its sales, its open shifts and its stock. |

## 4. Menu changes from anywhere (2:15)

_Change it once on the web. Every POS follows._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | A new price for the pilau, in the list for every branch. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-5-price` step 7 | The new price is in the list, for every branch. Each POS sells at it after its next refresh. |
| 2 | Or raise all the drinks at once. You see every new price before it applies. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-6-bulk-price` step 7 | Each drink, its price now and its new price. Check them. |
| 3 | One branch has no grill? Take the dish off its menu only. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-10-branches` step 9 | Saved: on at Ngong Road, off at Westlands. The price and everything else stay the same for both. |
| 4 | Breakfast only in the morning: outside its hours, the POS hides it. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-2-menu-hours` step 10 | Breakfast now shows its hours. Outside them the POS hides the Breakfast tab and its items, and refuses one scanned anyway. |
| 5 | A lunch special, weekdays 12 to 2, at every branch. It applies by itself. _(Needs the online licence)_ | Web dashboard: `web/hotels/offers-3-offer` step 13 | Lunch special is saved: Pilau at KES 450, weekdays 12:00 to 14:00, at every branch. “Switch off” pauses it. |

## 5. Stock and kitchen costs (2:52)

_What you bought, what you used, what went to waste._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | When a dish sells, its recipe takes its ingredients off your stock. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-6-ingredients` step 2 | When a dish sells, its recipe takes its ingredients off stock. |
| 2 | Onions running low and dhania out: you see it before the kitchen does. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-6-ingredients` step 4 | Onions: 3.5 kg left, under their reorder level of 8 kg. They show “LOW”. |
| 3 | Receive deliveries against your order, even when only part of it came. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-13-receive` step 7 | Only 12 kg of beef came. Type 12; the rest stays on order. |
| 4 | What you owe each supplier, and what is overdue. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-11-pay` step 2 | Mama Fua Butchery is owed KES 28,500, and it is overdue. |
| 5 | Food cost: what the dishes should have used against what the kitchen used. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-8-food-cost` step 2 | “Actual food cost” is what the kitchen really used. The gap is waste, big portions, or stock gone missing. |
| 6 | Wastage, at cost, with the reasons and the items that cost you most. _(Needs the online licence)_ | Web dashboard: `web/hotels/stock-20-wastage` step 3 | Why, and which items cost the most. |

## 6. Reports that answer questions (3:34)

_For you, your manager and your accountant._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Your money by cash, M-Pesa and card, ready to check against your drawer and statement. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-4-dsr` step 7 | “Payment methods” splits the money by cash, M-Pesa, card and the rest. Check it against your cash and your M-Pesa statement. |
| 2 | Your M-Pesa statement against the POS: a sale with no money stands out. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-10-mpesa` step 8 | “Sales with no money” is the one to chase: NG-10693, KES 2,850 by Wanjiru. Its code is not on the statement, so check it with the cashier. |
| 3 | The tax inside your sales: VAT and the catering levy, for your returns. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-11-tax` step 2 | “Gross sales” is with tax; then the VAT and the catering levy in it; “Net sales” is what is left. |
| 4 | Each cashier’s orders, sales and average bill. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-12-staff` step 2 | Each cashier’s orders, sales, average order and share of the total. |
| 5 | Busy times: when you sell most, so you staff the right hours. _(Analytics add-on)_ | Web dashboard: `web/hotels/reports-2-analytics-areas` step 6 | The darker the square, the more you sold in that hour on that day. Put more staff on the dark ones; try offers in the pale ones. |
| 6 | And reports by e-mail, on the days you choose. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-13-stock-exports` step 6 | “Email schedule” at the top right sends reports to you by e-mail, on the days you choose. |

## Recap: You stay in control

- Shifts counted by the cashier and again by a manager
- Every void, refund and price change with a name and a reason
- Today’s sales at every branch, live on your phone
- Menu, prices and offers changed once, for every POS
- Ingredients, suppliers, food cost and wastage
- Reports for you, your manager and your accountant

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
