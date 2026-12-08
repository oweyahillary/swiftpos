# ZapTill for shops and minimarts

**For shops, minimarts and retail** · 4:44 · 20-shops-the-whole-picture.mp4

Scan, sell, count the stock and close the day, with every branch on your phone.

**Who it is for:** Owners and managers of shops, minimarts, supermarkets, hardware stores, pharmacies, boutiques and other retail counters.

**Demo data:** Real ZapTill screens on demo data: Kijani Basket, a demo minimart with two branches.

**Claims left out:** Shown on a minimart; a hardware store, pharmacy or boutique uses the same screens with its own departments and products. No claim is made about pharmacy-specific rules (prescriptions) or clothing sizes on the POS.

## 1. Ready in seconds (0:06)

_Each cashier, their own PIN and their own drawer._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Every cashier signs in with their own PIN. Each sale carries their name. | Desktop POS: `minimarts/cashier-1-open-shift` step 0 | This is the PIN screen. Every cashier has their own PIN. Never use someone else’s. |
| 2 | They count the drawer and type the opening float. | Desktop POS: `minimarts/cashier-1-open-shift` step 4 | Count the cash in the drawer and type it in “Opening float”. Type 0 if the drawer is empty. |
| 3 | A green “Shift open”: ready to sell. | Desktop POS: `minimarts/cashier-1-open-shift` step 7 | The top bar now shows a green “Shift open”. You are ready to sell. |

## 2. Scan and sell (0:27)

_A fast counter, even in the evening rush._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Scan a barcode, and the item is on the sale at its right price. | Desktop POS: `minimarts/cashier-2-scan-sale` step 2 | Milk 1L, KES 120. Scan the next item: Maize Flour 2kg. |
| 2 | No barcode? Tap it on the screen. Tomatoes sell by the kilo. | Desktop POS: `minimarts/cashier-2-scan-sale` step 3 | No barcode? Tap the item on the screen. Tomatoes are sold by weight. |
| 3 | Type the weight from the scale, and ZapTill works out the price. | Desktop POS: `minimarts/cashier-2-scan-sale` step 5 | ZapTill works out the amount: 1.25 kg at KES 120 a kilo is KES 150. |
| 4 | Or type a few letters to find any product. | Desktop POS: `minimarts/cashier-6-search` step 2 | Only the matching items are left. Tap the one the customer wants. |
| 5 | The total is always at the bottom. | Desktop POS: `minimarts/cashier-2-scan-sale` step 7 | Three items. The total is at the bottom: KES 455. |
| 6 | Paying cash? ZapTill works out the change. | Desktop POS: `minimarts/cashier-2-scan-sale` step 11 | ZapTill works out the change: KES 45. Count it out to the customer. |
| 7 | Paid. The receipt prints, and the next customer steps up. | Desktop POS: `minimarts/cashier-2-scan-sale` step 13 | “Payment successful”. The sale is saved and the receipt prints. Press “New order” for the next customer. |

## 3. Every way to pay (1:10)

_Cash, M-Pesa, card, or a bit of each._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | M-Pesa? The code from the customer’s message is saved with the sale. | Desktop POS: `minimarts/cashier-3-mpesa-split` step 2 | Ask to see the customer’s M-Pesa message. Type its code in “Reference”. |
| 2 | Or send the M-Pesa prompt to their phone, and see it received. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-5-mpesa` step 9 | The customer typed their M-Pesa PIN: “Payment received”. The POS records the M-Pesa code with the sale. |
| 3 | Part M-Pesa, part cash: both on the one sale. | Desktop POS: `minimarts/cashier-3-mpesa-split` step 13 | “Payment successful”. Both payments are saved on the one sale. |
| 4 | Customer forgot something? Hold their sale and serve the next one. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-4-hold` step 4 | The held sale waits at the top as “Order 1”, with its two items. |

## 4. Products and prices (1:38)

_Change it once, every POS follows._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Milk goes up? Change the price in the list, and the POS sells at it once synced. | Desktop POS: `minimarts/products-1-price` step 5 | ZapTill says what it saved: Milk 1L now costs KES 125. |
| 2 | Add a new product with its barcode from the web. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-3-add-product` step 8 | Scan the barcode on the pack with your barcode scanner, or type it. The POS then finds the product when it is scanned. |
| 3 | Weighed goods take the scale’s code, so the scale’s labels scan straight in. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-7-weight` step 9 | Type its scale code (PLU): 103, the same code as on your weighing scale. The scale’s labels then scan straight in, with the right weight. |
| 4 | Print price and barcode labels for your shelves and packs. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-9-labels` step 2 | Price and barcode labels, on a label printer, an office printer or A4 sticker sheets. A label shows today’s price: reprint it when the price changes. |
| 5 | Weekend drinks at 10% off: offers switch on and off by themselves. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-17-offers` step 3 | “Weekend drinks”: 10% off the drinks on Saturday and Sunday. |

## 5. Stock you can trust (2:14)

_Every sale counts down. You see what to order._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Each sale lowers the count. Cooking oil is below its line: “Critical”. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-13-stock-levels` step 2 | Cooking Oil 1L: only 3 left, below its line of 6. That is “Critical”. |
| 2 | Press “Low stock” for just what needs ordering. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-13-stock-levels` step 4 | To see only what needs ordering, press “Low stock”. |
| 3 | Stock from another branch? Count what arrived: 22 milks, not 24. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-15-transfers` step 5 | Only 22 Fresh Milk arrived. Type 22. |
| 4 | Received, and the shortfall is on record. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-15-transfers` step 8 | Received. The stock is in this branch now, and the shortfall is on record. |
| 5 | Expired milk is written off with its reason, not lost. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-14-wastage` step 5 | Choose why: “Expired”. |

## 6. A clean close every day (2:46)

_Counted by the cashier, checked by a manager._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | At the end of a shift, the cashier’s count is checked against what ZapTill expected. | Desktop POS: `minimarts/cashier-4-close-shift` step 5 | ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why. |
| 2 | A manager counts again and confirms, with any difference and its reason. | Desktop POS: `minimarts/manager-1-confirm-shift` step 9 | “Shift confirmed”. The cash difference and your reason are saved with the shift. |
| 3 | Close the day on a variance of KES 0, or a note that says why. | Desktop POS: `minimarts/manager-3-close-day` step 4 | Your count matches what ZapTill expected: the variance is KES 0. If it is not, write why in “Notes”. |

## 7. Know your regulars (3:11)

_Customers by name, with what they spend._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Add the customer to the sale. Their details are saved only if they agree. | Desktop POS: `minimarts/cashier-5-customer` step 4 | Read them the line on the screen. Only if they agree, tick “Save my details for next time”. |
| 2 | Every customer served by name: their points, what they spent and their visits. _(Needs the online licence)_ | Web dashboard: `web/minimarts/customers-1-list` step 2 | Every customer your POS has served by name, from all branches together: 18 at Kijani Basket. Each has a tier, points, total spent and visits. |
| 3 | “At risk”: regulars you have not seen lately. A call or an offer may bring them back. _(Needs the online licence)_ | Web dashboard: `web/minimarts/customers-1-list` step 4 | “At Risk” are regulars you have not seen lately. A call or an offer may bring them back. |

## 8. Your shop on your phone (3:39)

_The web dashboard, live, for every branch._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Today’s best sellers, at every branch, live. _(Needs the online licence)_ | Web dashboard: `web/minimarts/start-2-cockpit` step 6 | “Top sellers today” are the products that brought in the most. Today that is Maize Flour 2kg. |
| 2 | And what is running low, so you order in time. _(Needs the online licence)_ | Web dashboard: `web/minimarts/start-2-cockpit` step 8 | “Low stock” lists what is running out at the branch you pick. Press “Refresh” to update the page at any time. |
| 3 | What sold, what it brought in, and the margin on each product. _(Needs the online licence)_ | Web dashboard: `web/minimarts/reports-6-item-mix` step 2 | Best sellers first: how many sold, the money they brought in, their share, their cost and their margin. |
| 4 | “What sells together”: ideas for what to place side by side. _(Analytics add-on)_ | Web dashboard: `web/minimarts/reports-1-analytics` step 8 | “What sells together” lists what customers buy in the same order: ideas for a combo, or for what to put side by side. |

## 9. Room to grow (4:05)

_More counters, more branches, one system._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Several counters? A branch server adds them up: each one’s sales, side by side. | Branch server: `minimarts/server-2-every-pos` step 2 | “By POS”: each POS’s sales today, side by side. |
| 2 | A second branch? See it alone, or both together. _(Needs the online licence)_ | Web dashboard: `web/minimarts/start-4-branch` step 3 | Now every page shows Githurai alone: its sales, its open shifts and its stock. |
| 3 | Choose which branch sells which product. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-10-branches` step 9 | Saved: on at Kahawa West, off at Githurai. The price and everything else stay the same for both. |

## Recap: Your shop on ZapTill

- Scan, weigh and sell fast, with the change worked out
- Cash, M-Pesa and card on any sale
- Prices, barcodes, labels and offers, set once
- Stock that counts down, with low items flagged
- Shifts counted twice and every day closed clean
- Every branch live on your phone

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
