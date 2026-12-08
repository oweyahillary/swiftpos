# ZapTill for restaurants, cafés and bars

**For restaurants, cafés and bars** · 4:54 · 10-restaurants-the-whole-picture.mp4

From the first order to the last count of the night, on one system.

**Who it is for:** Owners and managers of restaurants, cafés, bars, hotels’ kitchens and takeaways.

**Demo data:** Real ZapTill screens on demo data: Mama Lishe Grill, a demo restaurant with two branches.

## 1. Open in seconds (0:06)

_Every cashier signs in and starts on a counted drawer._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Each cashier has their own PIN, so every sale carries their name. | Desktop POS: `hotels/cashier-1-open-shift` step 0 | This is the PIN screen. Every cashier has their own PIN. Never use someone else’s. |
| 2 | They count the drawer and type the opening float. | Desktop POS: `hotels/cashier-1-open-shift` step 4 | Count the cash in the drawer and type it in “Opening float”. Type 0 if the drawer is empty. |
| 3 | A green “Shift open”, and the table map is ready. | Desktop POS: `hotels/cashier-1-open-shift` step 7 | The top bar now shows a green “Shift open”. You are ready to sell. |

## 2. Quick sales at the counter (0:27)

_Takeaway, snacks and drinks, rung up in a few taps._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Tap the dishes the customer wants: here, a Quarter Chicken. | Desktop POS: `hotels/cashier-2-cash-sale` step 1 | Tap each item the customer wants. Here, a Quarter Chicken. |
| 2 | A long menu? Type a few letters, and only the matching dishes are left. | Desktop POS: `hotels/cashier-6-search` step 3 | Only the matching items are left. Tap the one the customer wants. |
| 3 | The order builds on the right, with the total at the bottom. | Desktop POS: `hotels/cashier-2-cash-sale` step 4 | Press “Charge” to take payment. |
| 4 | Tap the note the customer hands you, and ZapTill works out the change. | Desktop POS: `hotels/cashier-2-cash-sale` step 7 | ZapTill works out the change: KES 100. Count it out to the customer. |
| 5 | Paid. The sale is saved, the receipt prints, and the next customer is served. | Desktop POS: `hotels/cashier-2-cash-sale` step 9 | “Payment successful”. The sale is saved and the receipt prints. Press “New order” for the next customer. |

## 3. Tables and the kitchen (1:05)

_Seat the guests, take the order, and the kitchen gets a ticket._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Guests sit down at T4. Tap their table to start their order. | Desktop POS: `hotels/tables-1-send-kitchen` step 1 | Seat your guests, then tap their table. Here, T4. |
| 2 | Dishes ask their questions: this burger comes normal or spicy. | Desktop POS: `hotels/tables-1-send-kitchen` step 5 | The burger asks how it should be made. Tap “Spicy”. |
| 3 | Extras carry their own price: a garlic dip adds KES 50. _(Needs the online licence)_ | Desktop POS: `hotels/tables-1-send-kitchen` step 8 | Wings come with dips, KES 50 each. The guest wants garlic: tap “Garlic”. |
| 4 | “Send to kitchen”: the ticket prints in the kitchen, with the table number. | Desktop POS: `hotels/tables-1-send-kitchen` step 12 | Press “Send to kitchen”. The kitchen ticket prints with the table number. |
| 5 | Sent items are marked, so nothing is cooked twice. | Desktop POS: `hotels/tables-1-send-kitchen` step 13 | “Sent 3 items to kitchen”. A sent item shows the 🍳 mark, so nobody sends it twice. |
| 6 | “Well done”, “no onions”: notes print on the ticket and never change the price. | Desktop POS: `hotels/tables-3-notes-courses` step 4 | Tap a quick note, “Well done”, or type your own. |
| 7 | T4 turns amber: its items, its total and how long the guests have sat. | Desktop POS: `hotels/tables-1-send-kitchen` step 15 | T4 is amber now: its items, its total and how long it has been open. Tap it any time to add more. |

## 4. Bills the way guests pay (1:54)

_Cash, M-Pesa, card, or a bit of each._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Print the bill for the table to check before anyone pays. | Desktop POS: `hotels/tables-4-bill-split` step 1 | Press “Print bill”. The bill prints for the table to check. It is not a receipt, and nothing is paid yet. |
| 2 | Split it evenly, or let each guest pay for what they had. | Desktop POS: `hotels/tables-4-bill-split` step 4 | “Evenly” shares the bill between the people. “By item” lets each guest pay for what they had. |
| 3 | One guest pays cash, the other by card, on the same bill. | Desktop POS: `hotels/tables-4-bill-split` step 8 | The second guest pays by card. Tap “Card” for Person 2. |
| 4 | Both payments are on one receipt, and T5 is free for the next guests. | Desktop POS: `hotels/tables-4-bill-split` step 10 | “Payment successful”. The receipt shows both payments, and table T5 is free again. |
| 5 | M-Pesa? The code from the customer’s message is saved with the sale. | Desktop POS: `hotels/cashier-3-mpesa-split` step 2 | Ask to see the customer’s M-Pesa message. Type its code in “Reference”. |
| 6 | Or send the M-Pesa prompt straight to the customer’s phone. _(Needs the online licence)_ | Web POS (in a browser): `web/hotels/pos-5-mpesa` step 7 | Press “Send payment request”. The customer gets the M-Pesa prompt on their phone. |

## 5. Deliveries too (2:37)

_Phone orders with the rider and the address on the ticket._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | A customer phones for a delivery. Choose “Delivery”. | Desktop POS: `hotels/tables-6-delivery` step 1 | Then choose “Delivery” in the order panel. |
| 2 | Type the rider taking it. | Desktop POS: `hotels/tables-6-delivery` step 2 | Type the name of the rider taking it: Brian. |
| 3 | The address and phone number go on the kitchen ticket and the receipt. | Desktop POS: `hotels/tables-6-delivery` step 7 | Type the address and the phone number. |
| 4 | Saved as a delivery by Brian. The receipt, with the address, goes with him. | Desktop POS: `hotels/tables-6-delivery` step 12 | “Payment successful”. The sale is saved as a delivery by Brian. The receipt, with the address, goes with him. |

## 6. Your menu, your way (3:04)

_Prices, choices and offers you control._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Change a price right in the list: Chicken Wings is now KES 700 on every POS once it syncs. | Desktop POS: `hotels/menu-1-price` step 5 | ZapTill says what it saved: Chicken Wings now costs KES 700. |
| 2 | Sizes as upgrades: a large chips costs more, a regular is included. _(Needs the online licence)_ | Desktop POS: `hotels/menu-3-choices` step 3 | Its size is an upgrade: Regular is included at 0, and the customer pays more for Large. |
| 3 | Happy hour: 20% off drinks, weekdays from 5 to 7. It switches on by itself. _(Needs the online licence)_ | Desktop POS: `hotels/manager-15-offers` step 3 | “Happy Hour drinks”: 20% off the drinks, Monday to Friday, 17:00 to 19:00. |
| 4 | Add photos on the web, and they show on the POS buttons. _(Needs the online licence)_ | Web dashboard: `web/hotels/catalogue-7-photo` step 7 | The bucket now has its photo. The POS shows it on the item’s button, and so does your QR menu. |

## 7. A clean close every night (3:37)

_Counted by the cashier, checked by the manager._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Closing a shift shows the sales and the cash the drawer should hold. | Desktop POS: `hotels/cashier-4-close-shift` step 1 | Your shift so far: the orders, the sales by each way of paying, and the cash that should be in the drawer. |
| 2 | The cashier types what they counted. Green means it balances. | Desktop POS: `hotels/cashier-4-close-shift` step 5 | ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why. |
| 3 | Then the manager counts the drawer again and types what they found. | Desktop POS: `hotels/manager-1-confirm-shift` step 4 | Count the cash in the drawer and type what YOU counted. Here, KES 14,300. |
| 4 | Confirmed, with the difference and the reason kept for good. | Desktop POS: `hotels/manager-1-confirm-shift` step 9 | “Shift confirmed”. The cash difference and your reason are saved with the shift. |
| 5 | Day closed. Tomorrow starts on a clean count. | Desktop POS: `hotels/manager-3-close-day` step 6 | “Day closed”. The day’s count is saved. A shift opened later today starts a new count. |

## 8. The owner’s view (4:10)

_Know what sells, from wherever you are._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | The web dashboard: today’s sales at every branch, live. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 0 | The Cockpit is the first page you see. It shows today at every branch, and refreshes by itself every minute. |
| 2 | Your best sellers today, and what they brought in. _(Needs the online licence)_ | Web dashboard: `web/hotels/start-2-cockpit` step 6 | “Top sellers today” are the dishes that brought in the most. Today that is Nyama Choma 1kg. |
| 3 | The menu matrix: which dishes to push, re-price or drop. _(Needs the online licence)_ | Web dashboard: `web/hotels/reports-7-menu-matrix` step 2 | Stars are popular and earn well. Keep them, and put them where customers see them. |
| 4 | “What sells when”, so the kitchen is ready before the rush. _(Analytics add-on)_ | Web dashboard: `web/hotels/reports-1-analytics` step 6 | “What sells when” shows the top sellers in each part of the day, so you know what to prepare before it gets busy. |

## Recap: Your restaurant on ZapTill

- Quick counter sales and a table map for dine-in
- Kitchen tickets with choices, extras and notes
- Bills split by guest, by item or by way of paying
- Deliveries with the rider and the address
- Shifts counted twice and the day closed clean
- Menu, prices and reports from anywhere

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
