# Pricing: decided by the owner (2026-12-23)

| Per branch | A day | A month (30 days) |
|---|---|---|
| Online | KES 150 | KES 4,500 |
| Themes | KES 150 | KES 4,500 |
| Analytics | KES 150 | KES 4,500 |
| Attendance | KES 100 | KES 3,000 |
| **All 4** | **KES 400** | **KES 12,000** |

Bought one by one, all four cost KES 550 a day (KES 16,500 a month). The bundle saves **KES 150 a day (KES 4,500 a month)**, and the site shows that saving.

All the numbers live in `apps/website/src/lib/pricing.ts`.

---

# The research behind my first proposal

My first proposal was Analytics KES 200 a day, Attendance KES 100 a day, and all four for KES 500 a day.
The owner decided on the prices above instead.

## Why Analytics at KES 200 a day

- **Abroad, analytics is sold as a paid tier per location.**
  - Shopify POS Pro: about $89 per location a month, which is about KES 11,500.
  - Square Plus: $49 a month, about KES 6,300.
  - Analytics add-ons in general: $45–75 per location a month.
- **In Kenya, a whole POS sells for KES 1,500–6,000 a month.** For example, Veira charges KES 2,999–5,999, sell.ke's restaurant tier is KES 5,499, and Uzapoint is about KES 1,500–4,000 per point of sale. An add-on priced above a whole local POS would be a hard sell.
- **KES 6,000 sits at the bottom of the global range and level with a top local plan.** It's below the KES 10,000 first planned, so it's easier to say yes to.
- **The pitch is that it pays for itself.** Our own demo shows it finding "KES 25,200 a month more profit" and "KES 18,255 at risk if it runs out". One right call a month covers it.
- Room to grow: if clients take it readily, it can go to KES 250 a day (KES 7,500 a month) later.

## Why Attendance at KES 100 a day

- **Kenyan attendance and HR tools charge per employee.**
  - About KES 50–300 per employee a month in general.
  - FaidiHR is reported at KES 120–220 per employee.
  - SmartHR is KES 50–150 per employee plus a base fee.
- **Global POS tools charge per location.** Loyverse Employee Management is $25 per store a month, about KES 3,200. Square Team Plus is $35–45, Homebase Essentials $30.
- **KES 3,000 a month covers unlimited staff.** A branch with 20 staff would pay that much at KES 150 per head elsewhere. "One price, every member of staff" is the selling line, and it includes the cooks, cleaners and guards who never touch the point of sale.
- **The client also buys the fingerprint device**, about KES 15,000–30,000 one-off (ZKTeco). Keeping the monthly price low makes the total easy to accept.
- This is higher than the +KES 2,000 first planned in October 2026. It now includes the week and month charts and the manager report on the desktop.

## How the site words it

- Prices are shown **by the day**, with the monthly figure beside each one: "KES 150 a day · KES 4,500 a month, per branch".
- Online is pitched as costing "about what a plate of chips costs".
- One section answers "Why it costs less than it looks":
  - one short drawer: KES 200 a day is KES 6,000 a month;
  - no cut of your sales;
  - the first month free.
- The FAQ says plainly that billing is monthly (or 3, 6 or 12 months), and that Themes, Analytics and Attendance sit on top of Online.
- The setup stays a tailored quote. The quote form now covers every business type and asks which plans the client is interested in.

## Sources

- SmartHR Kenya pricing: https://smarthr.co.ke/pricing
- FaidiHR vs SmartHR (third party): https://liners.com/compare/faidihr-vs-smarthr-kenya
- GPS attendance app Kenya (range): https://zamacore.com/blog/gps-attendance-app-kenya/
- ZKBioTime / device price list: https://www.techyshop.co.ke/biometric-access-control-and-time-attendance-price-list/
- POS software prices in Kenya: https://veirahq.com/blog/pos-pricing-models-kenya/
- POS system cost in Kenya: https://sell.ke/pos-pricing-kenya
- M-Pesa POS integration (Uzapoint range): https://paybillke.com/guides/mpesa-pos-integration-kenya-2026
- Shopify POS pricing: https://costbench.com/software/retail-pos/shopify-pos/
- Loyverse pricing: https://loyverse.com/pricing
- Square team management: https://square.com/ca/en/point-of-sale/team-management
- Homebase pricing: https://www.joinhomebase.com/pricing

Most of the Kenyan figures come from vendor or third-party pages. Treat them as indicative.
