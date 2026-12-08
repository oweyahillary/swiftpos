# Tables, kitchen tickets and bills

**For restaurants, cafés and bars** · 4:24 · 11-restaurants-tables-kitchen-bills.mp4

How a busy dining room runs on ZapTill: every table, every ticket, every way to pay.

**Who it is for:** Restaurant, café and bar owners and managers who serve at tables, and the head waiters and cashiers who run the floor.

**Demo data:** Real ZapTill screens on demo data: Mama Lishe Grill, a demo restaurant.

**Claims left out:** Reservations and the waitlist are shown on the web dashboard only (that is where they are recorded). Courses and moving a table need the online licence on the desktop POS, and are labelled.

## 1. Your floor at a glance (0:06)

_Every table, free or busy, on one screen._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | The POS opens on your table map. Amber tables have guests with an open order. | Desktop POS: `hotels/tables-1-send-kitchen` step 0 | For guests eating in, the POS opens on the table map. An amber table already has an open order. |
| 2 | Set up your tables once on the web: their names, seats and sections. _(Needs the online licence)_ | Web dashboard: `web/hotels/settings-9-tables` step 3 | Ngong Road's tables: 8, with 40 seats, in 2 sections. |
| 3 | “Floor Plan” places each table on the POS screen the way your room is laid out. _(Needs the online licence)_ | Web dashboard: `web/hotels/settings-9-tables` step 11 | “Floor Plan” sets where each table sits on the POS screen. |
| 4 | Bookings for the day, by time: the guests, the table and a phone number. _(Needs the online licence)_ | Web dashboard: `web/hotels/customers-7-reservation` step 1 | Today's bookings at Ngong Road, by time: 8 of them. Each shows the time, the guests, the table and a phone number. |
| 5 | Full house? Walk-ins join the waitlist, and you can see who came first. _(Needs the online licence)_ | Web dashboard: `web/hotels/customers-8-waitlist` step 2 | Hassan Abdi came first, so is number 1. It shows how long they have waited. |

## 2. Taking the order (0:45)

_Choices and extras asked at the table, not guessed in the kitchen._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Tap the guests’ table: here, T4. | Desktop POS: `hotels/tables-1-send-kitchen` step 1 | Seat your guests, then tap their table. Here, T4. |
| 2 | Type how many guests are seated. | Desktop POS: `hotels/tables-1-send-kitchen` step 3 | Type how many guests are at the table under “Pax”: 2. |
| 3 | A dish with a choice asks for it: normal or spicy. | Desktop POS: `hotels/tables-1-send-kitchen` step 5 | The burger asks how it should be made. Tap “Spicy”. |
| 4 | Extras are ticked with their own price: a garlic dip for the wings. _(Needs the online licence)_ | Desktop POS: `hotels/tables-1-send-kitchen` step 8 | Wings come with dips, KES 50 each. The guest wants garlic: tap “Garlic”. |
| 5 | Each dish shows its choices and extras on the order. | Desktop POS: `hotels/tables-1-send-kitchen` step 11 | Each dish shows its choices and extras on the order. |

## 3. Clear kitchen tickets (1:16)

_The kitchen gets exactly what to cook, and for which table._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | “Send to kitchen” prints the ticket with the table number. | Desktop POS: `hotels/tables-1-send-kitchen` step 12 | Press “Send to kitchen”. The kitchen ticket prints with the table number. |
| 2 | Sent items are marked, so nobody sends them twice. | Desktop POS: `hotels/tables-1-send-kitchen` step 13 | “Sent 3 items to kitchen”. A sent item shows the 🍳 mark, so nobody sends it twice. |
| 3 | A note on a dish: “Well done”. It prints on the ticket, never changes the price. | Desktop POS: `hotels/tables-3-notes-courses` step 4 | Tap a quick note, “Well done”, or type your own. |
| 4 | A note for the whole order: one guest has a nut allergy. | Desktop POS: `hotels/tables-3-notes-courses` step 8 | Type it: one guest has a nut allergy. |
| 5 | Courses: starters fire now, the mains wait… _(Needs the online licence)_ | Desktop POS: `hotels/tables-3-notes-courses` step 11 | A course waits (“Held”) until you send it. Starters should go now: tap “Held” to make it “Fires now”. |
| 6 | …until you press “Fire Mains” when the starters are eaten. _(Needs the online licence)_ | Desktop POS: `hotels/tables-3-notes-courses` step 14 | “Sent 1 item to kitchen”. When the starters are eaten, press “Fire Mains”. |
| 7 | Print stations send each dish to its own printer: kitchen, bar or grill. _(Needs the online licence)_ | Web dashboard: `web/hotels/devices-4-stations` step 3 | A station is one job: a kitchen, a bar, a packing bench. Each POS then sends its tickets to the right printer. |
| 8 | Or show the orders on a kitchen screen, with how long each has waited. _(Needs the online licence)_ | Web dashboard: `web/hotels/devices-5-kds` step 9 | The kitchen display for Ngong Road: each order as it comes from the POS, with how long it has waited. |

## 4. More rounds, moved tables (2:10)

_The order stays with the table until the bill is paid._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Tap a busy table and its order is back, just as it was. | Desktop POS: `hotels/tables-2-hold-resume` step 1 | Their order is back on the right, as it was. The 🍳 mark shows what the kitchen already has. |
| 2 | Another round of sodas? Add it. | Desktop POS: `hotels/tables-2-hold-resume` step 2 | They order another round of sodas. Tap “Soda 500ml”. |
| 3 | Only the new item goes to the kitchen, not the whole order again. | Desktop POS: `hotels/tables-2-hold-resume` step 3 | Press “Send to kitchen”. Only the new item goes; the kitchen does not get the rest again. |
| 4 | Guests want to sit outside? Move the order to a free table. _(Needs the online licence)_ | Desktop POS: `hotels/tables-5-transfer` step 2 | Only the free tables are offered. Tap “T6”. |
| 5 | The kitchen gets a “MOVED” ticket, and the old table is free again. _(Needs the online licence)_ | Desktop POS: `hotels/tables-5-transfer` step 5 | T6 has the order now, and T2 is free for the next guests. |

## 5. The bill, paid any way (2:45)

_Print it, split it, and take each part the way the guest pays._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | “Print bill”: the table checks it before paying. It is not a receipt. | Desktop POS: `hotels/tables-4-bill-split` step 1 | Press “Print bill”. The bill prints for the table to check. It is not a receipt, and nothing is paid yet. |
| 2 | Split evenly between the guests, or by item, each paying for what they had. | Desktop POS: `hotels/tables-4-bill-split` step 4 | “Evenly” shares the bill between the people. “By item” lets each guest pay for what they had. |
| 3 | One part each, worked out for you. | Desktop POS: `hotels/tables-4-bill-split` step 7 | One payment for each person, KES 1,050 each. The first guest pays cash. |
| 4 | The first guest pays cash, the second by card. | Desktop POS: `hotels/tables-4-bill-split` step 8 | The second guest pays by card. Tap “Card” for Person 2. |
| 5 | Paid. Both payments are on the receipt, and the table is free. | Desktop POS: `hotels/tables-4-bill-split` step 10 | “Payment successful”. The receipt shows both payments, and table T5 is free again. |
| 6 | Part M-Pesa, part cash? Type the M-Pesa amount… | Desktop POS: `hotels/cashier-3-mpesa-split` step 9 | The customer sends KES 1,000 by M-Pesa. Type 1000 in the M-Pesa line’s “Amount”. |
| 7 | …and the rest is cash. Both are saved on the one sale. | Desktop POS: `hotels/cashier-3-mpesa-split` step 12 | M-Pesa and cash now add up to the total. Press “Charge”. |

## 6. Takeaway and delivery (3:31)

_The counter keeps moving while the dining room fills._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | A takeaway customer steps aside? Hold the order and serve the next one. | Desktop POS: `hotels/tables-2-hold-resume` step 9 | They step aside to take a call. Press “Hold order” and serve the next customer. |
| 2 | Every held order waits here, with how long it has waited. | Desktop POS: `hotels/tables-2-hold-resume` step 11 | Every held order: its name, number, items, how long it has waited and its total. |
| 3 | Deliveries carry the rider’s name… | Desktop POS: `hotels/tables-6-delivery` step 2 | Type the name of the rider taking it: Brian. |
| 4 | …and the address and phone number, printed on the ticket and the receipt. | Desktop POS: `hotels/tables-6-delivery` step 7 | Type the address and the phone number. |
| 5 | Saved as a delivery by Brian, so you know who took what. | Desktop POS: `hotels/tables-6-delivery` step 12 | “Payment successful”. The sale is saved as a delivery by Brian. The receipt, with the address, goes with him. |

## Recap: A dining room that runs itself

- Your table map, bookings and waitlist
- Choices, extras and notes on every ticket
- Courses fired when the table is ready
- Only new items go to the kitchen
- Bills split by guest, by item or by way of paying
- Takeaway held, deliveries tracked to the rider

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
