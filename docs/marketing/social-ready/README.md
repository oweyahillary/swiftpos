# ZapTill social assets — START HERE (morning handover)

_Left ready overnight 2026‑11‑27. Everything below is a local file in this repo — nothing was posted or committed; it's all here for you to upload._

Four folders, each with its own `README.md` (what it is + exactly where to use it):

| Folder | What | Where it goes | Status |
|---|---|---|---|
| **01-profile-picture** | The teal "Z" avatar | IG + FB profile photo | ✅ already set |
| **02-first-post** | "Meet the POS for Kenyan restaurants" + story | IG/FB feed + story | ✅ already posted (restaurant-first) |
| **03-every-business-banner** | "One POS for **every** Kenyan business" — square + FB cover | IG feed (square) · FB page cover (wide) | ⬜ ready to post |
| **04-ig-grid-banner** | The same, sliced into a 3-tile IG grid banner | IG feed, 3 posts in a row | ⬜ ready to post |

## Suggested plan for this morning
1. **Set the FB page cover** → `03-every-business-banner/zaptill-banner-fb-cover.png`.
2. **Update your IG + FB bio** to the broad one (in `../social/launch-kit.md` → "Profile bio"): "⚡ The POS for every Kenyan business…". Add a `wa.me/<number>` WhatsApp link in the website field; make IG a Professional account, category "Software".
3. **Post the every-business message** — pick ONE of:
   - **Simple:** post `03/zaptill-banner-square.png` to IG + FB feed and **pin it**. Zero upkeep. ← recommended if you don't want fuss.
   - **Grid banner:** post the 3 tiles from folder `04` in the exact order (`3-right` → `2-mid` → `1-left`) so your IG grid top row becomes one banner. Looks great, but only stays aligned if later posts come in 3s. See `04/README.md`.
4. **Captions** for all of the above are in `../social/launch-kit.md` (copy-paste ready).

## Scope note
The marketing direction was **broadened to every business type** (not restaurants only). The banners (03, 04) and the new bio reflect that; the first post (02) was the earlier restaurant-first piece. Keep new material broad; keep claims to things true for any business (M-Pesa, offline, one screen, stock, daily close) — no pricing on public posts.

## To save all of this into git (optional, when you're ready)
These files aren't committed. A single add/commit for the whole social set:
```bash
cd /c/swiftpos/pos-print && git add docs/marketing/social-ready docs/marketing/posters/banner.html docs/marketing/posters/grid-banner.html docs/marketing/posters/_render-banner.cjs docs/marketing/posters/_render-grid.cjs docs/marketing/posters/first-post.html docs/marketing/posters/pfp.html docs/marketing/posters/_render-social.cjs docs/marketing/social/launch-kit.md docs/marketing/posters/exports/zaptill-pfp*.png docs/marketing/posters/exports/first-post-*.png docs/marketing/posters/exports/zaptill-banner-*.png docs/marketing/posters/exports/zaptill-ig-grid-*.png && git commit -m "Marketing: social-ready kit (profile, first post, every-business banner, IG grid) + captions

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```
(Don't commit `docs/marketing/posters/node_modules/` — it's the throwaway render install.)

A document version of this handover is in this folder: **`ZapTill-social-handover.html`** — double-click to view in a browser, or open it in Word (Word → File → Open → the .html file).
