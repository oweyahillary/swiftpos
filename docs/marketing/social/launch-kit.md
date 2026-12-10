# ZapTill — launch social kit (Instagram + Facebook)

_Prepared overnight 2026‑11‑27 for a morning post. Restaurant POS only, no pricing, true claims. Artefacts are local._

## The assets (render these are already done — just upload)

| What | File | Size | Where |
|---|---|---|---|
| **Profile picture** (IG + FB) | `docs/marketing/posters/exports/zaptill-pfp.png` (HD: `-hd`) | 1080² | Set as the page avatar on both |
| **First post — feed** | `docs/marketing/posters/exports/first-post-feed.png` (HD: `-hd`) | 1080² | IG feed + FB feed |
| **First post — story/status** | `docs/marketing/posters/exports/first-post-story.png` (HD: `-hd`) | 1080×1920 | IG story + FB story + WhatsApp status |

Use the plain (non‑`-hd`) files to upload — they're the exact platform size; the `-hd` ones are 2× if you ever need print/zoom. Source HTML: `pfp.html`, `first-post.html` (re‑render with `node _render-social.cjs`).

---

## Profile bio (IG + FB) — the every-business direction (2026‑11‑27)

Scope broadened: ZapTill markets to **every** Kenyan business, not restaurants only. Paste into the IG bio (and the FB page intro):

```
⚡ The POS for every Kenyan business
M-Pesa · works offline · stock · daily close
📲 Book a free demo 👇
```

Variety-led alternative: line 2 → `Shops · restaurants · bars · fuel · salons & more`.

- **Website field:** `zaptill.co.ke` — or a `wa.me/<number>` WhatsApp link (fastest conversion in Kenya).
- Make it a **Professional/Business account**, category **"Software"**, with a **Message/Contact** button; note bubble: "DM us 'DEMO'".
- Matching asset: the every-business banner (`posters/banner.html` → `exports/zaptill-banner-square.png` + `-fb-cover.png`). The first post below was written restaurant-first (already posted); new material goes broad.

---

## Instagram caption (copy‑paste)

⚡ The POS built for Kenyan restaurants is live.

ZapTill runs your whole floor from one screen:
• Take orders at the table, hold & split bills
• Charge by M‑Pesa or cash
• Fire tickets straight to the kitchen
• Close the day with numbers you can trust

And when the internet drops, it keeps selling — every order is saved and syncs the moment you're back online.

Fewer lost sales. No guesswork at close. A till that works the way a busy Kenyan kitchen actually runs.

📲 Book a free demo → link in bio (or DM us "DEMO")
🌐 zaptill.co.ke

#ZapTill #RestaurantPOS #POSKenya #RestaurantKenya #NairobiRestaurants #MpesaPayments #RestaurantManagement #KenyanFood #FoodBusinessKE #HospitalityKenya

---

## Facebook caption (copy‑paste)

Meet ZapTill — the point‑of‑sale built for Kenyan restaurants. ⚡

One screen for the floor, the kitchen and the cash:
✅ Tables & tabs — hold and split any bill
✅ M‑Pesa and cash, reconciled for you
✅ Kitchen tickets sent the moment you ring the order
✅ Shift & daily close with clean, trustworthy numbers
✅ Keeps selling even when the internet goes down — nothing is lost

From a busy Friday at the nyama choma joint to a steady neighbourhood café, ZapTill keeps your service fast and your books tidy.

👉 Book a free demo: zaptill.co.ke
📩 Or send us a message and we'll show you how it works for your restaurant.

---

## Every-business banner + IG grid — captions (the broad direction, 2026‑11‑27)

**Every-business square banner (`social-ready/03`) & the IG grid LEFT tile (`social-ready/04`) — main caption:**

```
⚡ One POS for every Kenyan business — now live.

Shop, restaurant, bar, salon, fuel station or gas depot — ZapTill runs your counter, your stock and your cash from one screen.

✅ M-Pesa & cash
✅ Works offline — keeps selling when the internet drops
✅ Stock & daily close, with numbers you can trust

Shops · Minimarts · Restaurants · Cafés · Bars · Salons · Butcheries · Fuel · Gas · Parking · Pharmacies · & more.

📲 Book a free demo → DM us "DEMO" or visit zaptill.co.ke

#ZapTill #POSKenya #PointOfSale #MpesaPayments #SMEKenya #BusinessKenya #RetailKenya #RestaurantKenya #DukaKenya #KenyanBusiness #254
```

**IG grid — short captions for the other two tiles:**
- `2-mid`: `Built for every kind of Kenyan business ⚡ #ZapTill #POSKenya #MpesaPayments`
- `3-right`: `M-Pesa · offline · one screen. Book a free demo 👉 zaptill.co.ke #ZapTill #POSKenya`

**IG grid posting order:** post `3-right` FIRST → `2-mid` → `1-left` LAST (IG puts the newest top-left, so reverse order makes the top row read left→middle→right). See `social-ready/04/README.md`.

---

## First‑week posting plan (so the launch has legs)

- **Day 1 (launch):** this post on IG + FB feed, + the story on both + WhatsApp status. Pin the feed post.
- **Day 2:** a 15–30s **Reel/short video** of the real till in action (we already generate these — `apps/website/tools/till-shots/clip-grill.cjs`). Caption around ONE hook: "Taking an order to the kitchen in 4 taps."
- **Day 3:** carousel — "5 things that slow a restaurant down at closing time (and how one screen fixes them)."
- **Day 4:** the **offline** angle as its own post (reuse poster `f-offline`): "KPLC off? Internet down? You're still selling."
- **Day 5:** M‑Pesa + split bills post (`f-mpesa`, `f-split`).
- Keep **stories daily** (behind‑the‑scenes, a single feature tip, a poll: "What's your biggest headache at close?").

Cadence to hold after week 1: **3 feed posts + 1 Reel a week**, stories most days. Reels are what the Kenyan algorithm pushes hardest — lead with them.

## Growth / traction playbook (Kenya‑specific)

**Follow & engage (the first 50 follows matter):**
- Kenyan **food bloggers & reviewers** (e.g. the Nairobi food‑scene accounts, "eats/foodie" pages) — comment genuinely, don't pitch.
- **Restaurant & café owners** and their pages — this is your buyer. Like/comment, then DM a demo offer after a few genuine interactions.
- **Hospitality & SME communities** — Facebook groups like "Restaurant Owners Kenya", "SME Kenya", county‑level business groups. Join, be helpful, don't spam; share a tip post, not an ad.
- **Suppliers & adjacent services** — food distributors, POS‑hardware/printer sellers, M‑Pesa agents — potential referral partners.

**Content pillars (rotate):** (1) Product in action (Reels of the real till), (2) Owner pain → ZapTill fix, (3) Proof/numbers ("close the day in minutes"), (4) Local/relatable (nyama choma Fridays, Ramadan/December rush), (5) Social proof (a happy client clip — only with their permission).

**Hashtags:** mix 3 broad (#RestaurantPOS #POS #KenyanFood), 4 niche (#RestaurantManagement #RestaurantTech #MpesaPayments #FoodBusinessKE), 3 local (#NairobiRestaurants #MombasaEats #254). Rotate sets; don't reuse the exact same block every post.

**Lead capture:** one clear CTA everywhere — "Book a free demo". Put the link (`zaptill.co.ke`) in the IG bio and every FB post; add a **WhatsApp "Message us" button** on the FB page and a WhatsApp link in the IG bio (fastest conversion in Kenya). Reply to every DM within the hour during launch week.

**Geotag** every post (Nairobi/your town) and tag the venue when you feature a real restaurant (with permission).

**Paid, later:** once you've got 8–10 organic posts and a few demo leads, put a small boost behind the single best‑performing Reel targeted at "restaurant/café owners, Kenya, 25–55". Don't boost before you have an organic baseline.

**Don'ts (house rules):** no pricing on public posts (keep it for the demo call), market the **restaurant** POS only, and never claim a feature we haven't shipped.

---

### To publish the files into the repo (owner runs this)
```bash
cd /c/swiftpos/pos-print
git add docs/marketing/posters/pfp.html docs/marketing/posters/first-post.html \
  docs/marketing/posters/_render-social.cjs \
  docs/marketing/posters/exports/zaptill-pfp.png docs/marketing/posters/exports/zaptill-pfp-hd.png \
  docs/marketing/posters/exports/first-post-feed.png docs/marketing/posters/exports/first-post-feed-hd.png \
  docs/marketing/posters/exports/first-post-story.png docs/marketing/posters/exports/first-post-story-hd.png \
  docs/marketing/social/launch-kit.md
git commit -m "Marketing: ZapTill social profile picture + first launch post (feed + story)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```
(Don't commit `docs/marketing/posters/node_modules/` — it's the throwaway playwright-core install for rendering.)
