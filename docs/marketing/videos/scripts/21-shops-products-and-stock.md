# Products, scanning and stock

**For shops, minimarts and retail** · 4:27 · 21-shops-products-and-stock.mp4

From the supplier’s delivery to the customer’s bag: every item counted.

**Who it is for:** Shop, minimart, supermarket, hardware and pharmacy owners and the people who keep their products and stock.

**Demo data:** Real ZapTill screens on demo data: Kijani Basket, a demo minimart with two branches.

**Claims left out:** Stock, suppliers, purchase orders, transfers, counts and expiry are online-licence features and are labelled. Expiry is shown by batch; no claim is made about pharmacy regulations.

## 1. Your products, organised (0:06)

_Departments and categories, the way your shelves are._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Departments group your categories: groceries, drinks, household. The POS shows each as a tab. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-1-departments` step 2 | A department groups your categories: Groceries, Beverages, Household and Personal care. The POS shows each department as a tab across the top. |
| 2 | Categories sit inside them, each in its own colour so cashiers find it fast. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-2-categories` step 2 | Categories group your products: Dairy and eggs, Bakery, Butchery, Fresh produce and more. They are shared by both branches. |
| 3 | A new product: its price, and what it costs you. ZapTill shows the margin. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-3-add-product` step 6 | Type what it costs you to buy: KES 70. ZapTill shows the margin under it. |
| 4 | Scan the barcode on the pack, and every POS finds it when it is scanned. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-3-add-product` step 8 | Scan the barcode on the pack with your barcode scanner, or type it. The POS then finds the product when it is scanned. |
| 5 | Prices going up? Change a whole category at once, and check before it applies. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-5-bulk-price` step 7 | Each drink, its price now and its new price. Check them. |

## 2. Barcodes, scales and labels (0:46)

_Fast at the counter, right on the shelf._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | At the counter, a scan puts the item on the sale at its price. | Desktop POS: `minimarts/cashier-2-scan-sale` step 2 | Milk 1L, KES 120. Scan the next item: Maize Flour 2kg. |
| 2 | Goods from a local supplier with no barcode? ZapTill makes one for each. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-8-barcodes` step 6 | ZapTill counts first: 2 products will get a barcode. It shows the first codes, from your shop’s own numbering. |
| 3 | Sold by weight: the price is per kilo… _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-7-weight` step 7 | Further down, switch on “Sold by weight”. |
| 4 | …and a label from your shop scale scans in with its weight and price. _(Needs the online licence)_ | Web dashboard: `web/minimarts/settings-13-scale` step 6 | It reads: Beef (per kg), 0.8 kg at KES 650 a kg, KES 520. The POS rings it up the same way. |
| 5 | Each weighed item shows its weight and price on the sale and the receipt. _(Needs the online licence)_ | Web POS (in a browser): `web/minimarts/pos-3-weighed` step 5 | The order shows the weight and the price: 0.750 kg at KES 120 a kilo, KES 90. |
| 6 | Print shelf and barcode labels for everything that came in on a delivery. _(Needs the online licence)_ | Web dashboard: `web/minimarts/catalogue-9-labels` step 4 | …and tap “Add the items restocked”: one label for each piece that came in. |

## 3. Buying from suppliers (1:29)

_Order, receive, bill and pay, all in one place._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | What you owe your suppliers, what is overdue, and what is due this week. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-6-supplier` step 2 | At the top: what you owe suppliers, what is overdue, and what falls due in the next 7 days. |
| 2 | A purchase order fills in the last price you paid. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-9-po` step 7 | The last price paid fills in: KES 6 each. Change it if the price changed. |
| 3 | The delivery comes: count what arrived against the order. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-10-receive` step 6 | All 40 pieces of receipt rolls (80mm) came. Type 40. |
| 4 | Received. Your stock goes up at this branch. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-10-receive` step 11 | PO-0008 is “Received”: all of it came. |
| 5 | Pay the supplier, and it settles their oldest bill first. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-8-pay` step 7 | It picks the oldest bill, and the full amount owed. |

## 4. Stock you can trust (2:01)

_Every sale counts down. Every change has a reason._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | In stock, low and out of stock, for the branch you pick. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-1-levels` step 2 | The cards count your items: in stock, low, out of stock, and not tracked. |
| 2 | Milk is down to 9, under its low level, so it shows in amber. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-1-levels` step 6 | Milk 1L is down to 9. That is at or under its low level of 20, so it shows in amber. |
| 3 | An item’s history: each sale takes stock off… _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-5-history` step 4 | Each sale on the POS takes stock off. |
| 4 | …each delivery puts it back, with who delivered it. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-5-history` step 5 | A delivery adds it back, with who delivered it. |
| 5 | A correction after checking the shelf: 12 becomes 11, with the reason kept. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-3-correct` step 5 | 12 becomes 11. |
| 6 | On the POS too: cooking oil below its line shows “Critical”. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-13-stock-levels` step 2 | Cooking Oil 1L: only 3 left, below its line of 6. That is “Critical”. |

## 5. Counts without guesswork (2:40)

_Blind counts, checked before they change anything._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Counts are blind: whoever counts does not see what the system expects. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-15-count` step 3 | Tap “Start a count”. Counts are blind: whoever counts does not see what the system expects. |
| 2 | Count the shelf and type what is there. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-15-count` step 7 | Count the shelf and type it. Fresh Milk 500ml: 47. |
| 3 | Then the differences show, with what they cost. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-16-post-count` step 3 | The cards add up the differences: what is short, what is over, and the net value. |
| 4 | Only once you post it does the stock change. The count is kept. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-16-post-count` step 8 | Posted. Stock changed by the differences, and the count is kept. |

## 6. Waste and expiry (3:08)

_What is lost is written off, not hidden._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Batches that expire soon come first, so you sell them before they go off. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-18-expiry` step 3 | And batches that expire soon. Sell those first. |
| 2 | An expired batch is still on the shelf: 3 milks. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-18-expiry` step 5 | Milk 1L, batch BD-55120, has expired. 3 are left. |
| 3 | Write it off, and it goes in the wastage log as expired. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-18-expiry` step 7 | Written off. It is in the wastage log, as expired. |
| 4 | Wastage, at cost: why it happened, and which items cost you most. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-17-wastage` step 3 | Why, and which items cost the most. |

## 7. Branches that help each other (3:37)

_Move stock where it sells._

| # | Caption | Screen | What the recorded screen shows (training caption) |
|---|---|---|---|
| 1 | Eggs low here? See what the other branch has. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-13-ask` step 4 | Githurai has 6. |
| 2 | Ask them for some, with a note. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-13-ask` step 8 | Tap “Send request”. |
| 3 | They accept, and ZapTill makes the transfer for them. _(Needs the online licence)_ | Web dashboard: `web/minimarts/stock-14-answer` step 6 | ZapTill made a transfer and sent it. Githurai receives it under “Transfers”. |
| 4 | At the counter, the delivery is counted in: 22 milks came, not 24. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-15-transfers` step 5 | Only 22 Fresh Milk arrived. Type 22. |
| 5 | The stock is in, and the shortfall is on record. _(Needs the online licence)_ | Desktop POS: `minimarts/manager-15-transfers` step 8 | Received. The stock is in this branch now, and the shortfall is on record. |

## Recap: Every item accounted for

- Departments, categories, barcodes and margins
- Scale labels, weighed goods and printed shelf labels
- Suppliers, purchase orders, deliveries and bills
- Stock levels with a history for every change
- Blind counts, expiry and wastage written off
- Stock moved between branches, counted in

## Close

See ZapTill in your business. Ask for a demo: we set it up for the way you sell. WhatsApp or call 0717 675 635 · zaptill.co.ke. _The POS that keeps selling, even when the internet doesn’t._
