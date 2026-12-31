# SCOPE — Multilingual ZapTill (English + a second language; Arabic first)

Status: **Phase 1 (foundation) BUILT** on branch `feature/multilingual` (2026-12-20), not committed, not released.
Phase 2a (printouts), 2b (POS screens) and 3 (product names) BUILT 2026-12-20, same branch; phase 4 (back office) BUILT 2026-12-24; phase 5 (client-facing server text) BUILT 2026-12-24 — apply migration 217.
Before release: apply migration 215, the owner tests on their own printer, the client's reviewer checks the Arabic.

Requested by a client (Kenya) on 2026-12-19, who wants Arabic + English. Owner direction 2026-12-19/20 (below).

---

## 1. Decisions (owner, 2026-12-20)

| Question | Decision |
|---|---|
| Languages | English + **Arabic (first)** + Kiswahili. More languages later. |
| Translation review | The client provides their own Arabic reviewer. Arabic stays marked "draft" until they have checked it. |
| Pricing / control | **A switch in the admin portal**, per client (`posFeatures` → `multilingual`). The client cannot turn it on themselves. |
| Scope of the language | **One second language for the whole business.** The business can **default** to it ("the whole system can be in arabic"), and **each till** can still switch between English and the second language, and keeps its own choice ("a single till can operate in english or vice versa"). |
| Printouts | **Each printout is independent**: customer receipt, kitchen ticket and dispatch ticket each print in English, the second language, or both ("customer can be english, dispatcher and kitchen arabic"). |
| Printer test | The owner tests image printing on their own thermal printer first, before the client's. |
| Country | Kenya — KES, KRA rules unchanged. |

## 2. The design in one paragraph

ZapTill switches the feature on for a client in the admin portal. The owner then sets three things in **Settings › Business
› Languages**: the **second language**, the language **screens start in** (English or the second), and the language of
**each printout**. Every screen on every app (desktop till, web POS, Android Shop POS, dashboard, owner phone) can show
either language: a till keeps its own choice when switched (one tap), and each dashboard user keeps theirs. Products,
categories and modifiers get an optional second-language name (phase 3). Languages are data, not code: adding one later
means adding a translation file. With the switch off (or no second language chosen), everything is English, exactly as
today — the owner's settings are kept for when it is switched back on.

## 3. Languages

| Language | Script | Direction | Status |
|---|---|---|---|
| English | Latin | LTR | base, always present, fallback for any missing word |
| **Arabic** (العربية) | Arabic | **RTL** | draft — client's reviewer to check |
| Kiswahili | Latin | LTR | draft |

Later, on request: French, Somali, Amharic, Hindi/Gujarati, Chinese, Urdu (RTL)… — each is one entry in
`packages/core/src/languages.ts` plus one file in `packages/core/src/messages/`.

## 4. Who controls what

| Setting | Who | Where | Stored |
|---|---|---|---|
| Feature on/off for the client | **ZapTill** | Admin portal › POS switches › "Languages" | `feature_flags` `multilingual` |
| Second language | Owner (settings.business) | Dashboard › Settings › Business › Languages | `business_settings.second_language` (`ar`, `sw`, `''` = none) |
| Language screens start in | Owner | same | `business_settings.default_language` (`en` / `second`) |
| Each printout's language | Owner | same | `business_settings.receipt_languages` (JSON `{ receipt, kitchen, dispatch }`, each `en` / `second` / `both`) |
| This till's language | Anyone at the till, one tap | Till header | on the till (the PC / tablet), not per cashier |
| My dashboard language | Each user | Sidebar / phone "More" menu | in that user's browser |

No migration: the three settings ride `business_settings` and `/api/pos/init` like the receipt text. Their change-log
topics come from migration 151's key rules (`second_language`, `default_language` → setup; `receipt_languages` → look).
The cloud refuses the three settings while the switch is off.

## 5. How it is built

### 5.1 Screen text — DONE (foundation)
- `packages/core/src/i18n.ts` — ZapTill's own small translation engine (core has no dependencies): `{placeholders}`,
  plural forms by `Intl.PluralRules` (Arabic's six), fallback second language → English → key.
- `packages/core/src/languages.ts` — the language list, the setting keys, the cloud's checks, the readers
  (`secondLanguageIn` applies the admin switch; `activeLanguage` the till's own choice over the business default;
  `printLanguagesFor` each printout).
- `packages/core/src/messages/{en,ar,sw}.ts` — the words, bundled inside every app (offline). The compiler and the CI
  test refuse a language missing a key, or a translation using a placeholder English does not fill.
- `packages/ui/src/i18n.tsx` — `I18nProvider` (`surface="pos"` | `"office"`: the POS and the back office keep their own
  choices on the device, never each other's), `useI18n()` (`t('key')`), `LanguageToggle`, `usePageLanguage(on)`: only a
  translated screen (the POS screens) sets `<html lang dir>`, so the page reads right to left in Arabic while it shows
  and goes back to English, left to right, when it goes. The back office (not translated until phase 4) never mirrors.
- Phase 2b (BUILT): the POS screens read **word lists** — `packages/core/src/words/<list>.ts` (`defineWords(ns, en)`), each
  imported only by its screens so the English stays in that screen's chunk (the desktop main chunk keeps its budget).
  Arabic and Kiswahili sit in `messages/screens.{ar,sw}.ts`; `words/index.ts` lists every list (`ALL_WORD_SETS`).
  A screen: `const w = useWords(SALE_WORDS); w('charge', { amount })`. 15 lists, 1,245 words. The sale screen's words
  are split: `sale.ts` holds what both POS say, `saleWeb.ts` the web POS's own (its phone bar, parking, rooms), so the
  desktop's start-up chunk carries only its own words.
- The desktop's start-up chunk stays under its 460 kB budget (lazy-load-a517; 455.9 kB measured 2026-12-20). The word
  lists add their keys on top of the moved English, so what only some moments need now loads then: the table map
  (restaurants), the note editor, the shift close's confirm window and the Z-report printer. The hidden printable
  ZReportView in the shift panel was removed — the Z-report prints through ESC/POS and nothing read it any more.
- Moved, on BOTH POS: the sale screen (grid, cart, tabs, history), choice picker, payment (parts, customer, pager,
  fuel), shifts and the Z summary, notes, weighing, kitchen void, held orders, tables + transfer, open drawer, lock,
  sign-in (desktop PIN + technician access, web staff login, Open POS), void / refund, order detail, M-Pesa prompt +
  payments received, the web POS menu and the web shop (scan-first) screen.
- What is RECORDED stays English — void / refund reasons, kitchen payloads, a fallback cashier name — so the audit trail
  and the reports read the same in every language; only the screen translates them.
- Still English (known gaps): a few core messages (frozenMessage, hoursRefusal, outHereNote, filterSummary,
  emptyGridMessage, posTerminal open-shift line), the desktop main-process messages, the customer display's parking
  lines, the printed Z-report (ZReportView / web ZReportModal — a printable), the back-office tabs inside the web POS
  menu (reports, stock, customers). (2026-12-27: the core messages above are done; ParkingPOS.tsx is deleted.)

### 5.2 Right-to-left (Arabic)
- DONE: `dir="rtl"` on the page while a POS screen shows in Arabic (`usePageLanguage`); never on the back office (fixed
  2026-12-23: Arabic tapped on the web POS had turned the owner dashboard right to left, its English mirrored).
- Phase 2b (BUILT): the moved screens use direction-neutral classes (`ms-`/`me-`/`ps-`/`pe-`/`start-`/`end-`,
  `text-start`, `marginInlineStart`), and amounts sit in `dir="ltr"` so a figure never mirrors inside Arabic text.
- Amounts, phone numbers, M-Pesa codes and barcodes stay in Western digits (0–9) and never mirror.
- Fonts: Windows and Android already carry Arabic fonts; nothing to download.

### 5.3 Printouts — phase 2a, BUILT
Sample paper (the exact pixels the printer gets for the Arabic lines): `docs/multilingual/*.png`.

- English (and any printout set to English): byte for byte the paper before languages — the printing package's byte and
  sample checks pass unchanged.
- Kiswahili: the same layout in Kiswahili words, printer text.
- Arabic only: the whole printout drawn and MIRRORED — labels and names on the right, amounts on the left. Values inside
  an Arabic line (bill numbers, phone numbers, dates) are sealed left to right so they never come out reversed.
- Both: each English line, with the second language's words under it — labels only, every value printed once.
- Not translated, on purpose: the business's own text (name, header, footer) and M-Pesa's "Buy Goods" / "Paybill" (the
  customer looks for those names in their M-Pesa menu). Product names stay English until phase 3.
- Desktop: Arabic is drawn in one hidden, sandboxed window (`print/scriptRasterWindow.ts`); web POS / Android: on the
  page's own canvas. If drawing fails for any reason, that ticket prints in English — never lost.
- Test print on each printer station prints the sample in that printout's chosen language(s): how to check it on a
  printer before the client does.
- Words: `print.*` in `packages/core/src/messages/{en,ar,sw}.ts`; CI test `tests/i18n-printouts.test.mjs`.
- Three printouts, each with its own language: customer receipt, kitchen (order) ticket, dispatch ticket.
- Arabic prints as an **image** (shared/printing raster — already used for logos): a thermal printer's own fonts cannot
  join Arabic letters or run them right to left. Kiswahili prints as plain text.
- "Both" = each line in English with the second language under it; totals once.
- The owner tests on their own thermal printer first.

### 5.4 Product names — phase 3, BUILT
Owner, 2026-12-20: "Can we translate menu items also on the receipt also".

- **Data**: migration `215_menu_second_names.sql` adds a nullable `name_second` (1–120 characters) to `products` (so set
  meals / combos and fuel grades too), `categories`, `variant_groups`, `variant_options`, `modifier_groups`,
  `modifier_options`. **Apply it separately** before the cloud deploy that uses it. Nothing else changes meaning: NULL =
  the English name. `/api/pos/init` reads whole rows (`*`), so it does not fail on a database 215 has not reached yet.
- **The rule** (`packages/core/src/itemNames.ts`): `itemName(row, useSecond)` — the second name when wanted and typed,
  else English. Never machine-translated: the owner or their reviewer types each one.
- **Who may type it**: the cloud (`apps/server/src/lib/menuSecondNames.ts`) stores a typed name only while ZapTill's
  `multilingual` switch is on (403 otherwise); clearing is always allowed. The same rule for a change made on a desktop
  POS, offline too (`tillChanges` product/category `name_second`; `changeApply` refuses it for good while the switch is off).
- **Editors**: Dashboard › Products (product, category, set meal, variant and add-on groups and options — a "Name in
  Arabic" field, written right to left), and on the desktop POS the menu workbench (product) and Manage › Categories.
  Shown only while a second language is in force; an editor sends nothing then, so it never clears a typed name.
- **Desktop POS**: local schema 80 (REQUIRED moves) keeps `name_second` on the six tables and `combo_items`; a pull from an
  older cloud or branch server that does not send it keeps the POS's own; the branch server relays it to the LAN's POS.
- **Printouts**: each printout in its own language(s) (phase 2a) now says the menu's names in it too — Arabic drawn,
  Kiswahili as text, "both" = the second name under the English row, only where one was typed. English printouts are
  byte for byte unchanged. The desktop print bridge reads the names from its own menu (`print/menuSecondNames.ts`, by id
  or, for a reprint, by English name); the web reads them from the cart (`buildReceiptOrder`, `printRouted`) and, for a
  reprint, from `GET /api/orders/:id` (the cloud adds `product_name_second` / `option_name_second`). Orders keep English
  names only — a reprint shows today's translation.
- **POS screens** (BUILT with 2b): `useItemName()` (`@zaptill/ui/i18n`) shows `name_second` on the product grid, the
  category tabs and panel, the cart (incl. the choices' chips) and the choice pickers, when the POS reads the second
  language and a second name was typed.
- Not yet: the spreadsheet menu import (MenuUpload) has no second-language column; descriptions are not translated.
- CI test: `tests/i18n-product-names.test.mjs`.

### 5.4b The back office — phase 4 (owner, 2026-12-24: "build phase 4, translate the back office")
The web dashboard (and the owner phone app, which mounts it) and the desktop manager screens, in six parts:

| Part | What | Status |
|---|---|---|
| 1 | Groundwork: office word lists + catalogues per area, the chrome on both back offices, the desktop manager screens' own language, per-page mirroring, the office CI suite | **BUILT** |
| 2 | Daily: Overview, Orders / Sales, Expenses, Close Day / Branch, Shift reports, Open drawers, POS & Days (web + desktop) | **BUILT** |
| 3 | Reports, Analytics, Watch list, Table turnover (+ desktop Item Mix, Monthly pack, Credit sales) | **BUILT** |
| 4 | Catalogue + stock: Products, Menus, Categories, Combos, Labels, Stock, Inventory, Ingredients, POs, Suppliers, Transfers, Counts, Wastage, Expiry (web + desktop) | **BUILT** |
| 5 | People: Attendance, Customers / Credit / CRM, Offers, Discounts, Promotions, Approvals, Reservations (+ desktop) | **BUILT** |
| 6 | Settings (every section), Branches, Payment methods, Devices, Users and access, Help (+ desktop Settings, Printing, Staff) | **BUILT** |

Follow-up BUILT 2026-12-26: the desktop Settings sub-panels (M-Pesa, payment methods, reversal rules, category layout,
on-screen keyboard), the desktop Help screen, the shared helpers (stock warnings, numbering preview, availability,
attendance view, credit approvals, offers, relative dates, staff sign-in hints), the partner invite and old-address
e-mails, and the Watch-list loss alerts (apply migration 218).

Last screens BUILT 2026-12-27 (no migration): on both POS the menu-hours tab hints ("until 11:00", "from 17:00", "not
today") and the out-of-hours refusal (core menuHours.ts takes the screen's words; the menu and the item by their shown
name), the stock-count refusal, "… is out here", the grid's filter line and empty grid; the desktop's "This screen could
not load" fallback with its back labels (Close, Back to the POS / PIN screen, Sign out); the Android Shop POS's own screens
around the web POS — the PIN pad (with the language switch; its refusals by reason, the cloud's by code), the sync, away
and print strips and starting up — inside their own provider (ShopLanguages, reading the same on-device cache as the web
POS). SMS: ZapTill sends none, so nothing to translate. Still English by the rule below: the Shop POS's join / first
setup (no language is known before the first sign-in) and its technician This device page; a printer's own error.

Stays English: printouts and Excel / CSV exports (they follow the printout language), sign-in, onboarding, forced password change (no language is chosen yet), the admin portal (ZapTill's,
not the client's), the technician screens, and what the server writes (notification titles, emails — phase 5).

How it is built:
- **Words**: `packages/core/src/words/office/` — `nav.ts` (the chrome) and `common.ts` (Save, Cancel, Loading…, periods,
  table headings: said by many pages), then one folder per area (`daily/`, `reports/`, `catalogue/`, `people/`,
  `settings/`), each with its own lists and an `index.ts` (`<AREA>_SETS`, `<Area>Key`). Arabic and Kiswahili in
  `messages/office/<area>.{ar,sw}.ts`, typed by the area's keys — the compiler refuses a missing word. Areas never share
  a file, so they can be translated side by side.
- **Two surfaces**, as before: the back office keeps each person's own choice (`surface="office"`), never the POS's. The
  desktop manager screens now have their own provider (`OfficeLanguages`, inside `TillLanguages`) and their own toggle
  in the manager sidebar.
- **Mirroring page by page**: `usePageLanguage()` is a stack of claims — each translated page (and the POS) claims the
  page; the page reads right to left only while a translated screen shows, and back to English, left to right, when the
  last one goes. So between parts, a page still in English is never mirrored. The chrome reads the user's language at
  once; its layout uses direction-neutral classes (`start-`/`end-`, `ms-`/`me-`, `border-s`/`border-e`, `rtl:`).
- **Menu labels stay the identity** (the open group is remembered by its English label; the business-type relabels
  compare it): only what is drawn goes through `navLabel()`. The desktop nav is translated by key (`localiseNav`).

### 5.5 Not in the first release
- Server-written text (emails, daily summary, SMS) — English for now; phase 5.
- Training videos, /learn, the public website — stay English.

### 5.6 Keeping it from breaking later
- `tests/i18n-foundation.test.mjs` (27 checks) — the rules, the engine, the catalogues, and the wiring cloud → till →
  screen.
- `tests/i18n-screens.test.mjs` — every word list registered, Arabic plurals in all six forms, each moved screen reads
  its list on both POS, no English left showing on a moved screen (`scripts/i18n/find-screen-text.cjs`), recorded
  reasons stay English, amounts stay left-to-right.
- `tests/i18n-office.test.mjs` (phase 4) — every office list registered under its area, every word in every language,
  the chrome reads its words and shows no English on both back offices, every menu label has a word, the desktop nav
  is translated by key, and each moved screen listed in `tests/i18n-office/<area>.mjs` reads its lists, shows no
  English and (a page) turns the page. `tests/i18n-surfaces.test.mjs` refuses `usePageLanguage` on any back-office
  file not listed there.

## 6. Phases

| # | What | Status |
|---|---|---|
| 1 | Foundation: engine, catalogues (EN/AR/SW), admin switch, three settings (cloud + till cache + branch-server relay + web POS), the toggle on the desktop till / web POS / dashboard / owner phone, RTL page switch, Settings › Business › Languages, CI test | **BUILT** (branch `feature/multilingual`) |
| 2a | **Printouts**: receipts, kitchen and dispatch tickets in their languages (image printing for Arabic), desktop + web/Android | **BUILT** |
| 2b | **POS screens** (desktop + web/Android POS): sale, payment, shifts, orders, tables, sign-in, M-Pesa in word lists + RTL classes | **BUILT** |
| 3 | **Product names** in the second language: migration 215, editors (dashboard + desktop), sync (local schema 80), printouts | **BUILT** — apply migration 215 |
| 4 | **Back office** (web dashboard + owner phone + desktop manager screens), in six parts (§5.4b) | **BUILT** (all six parts, 2026-12-24) |
| 5 | Client-facing server text (owner 2026-12-24): each person's language on the server (migration 217), owner emails + in-app notifications, client-facing errors by code (~280 sentences, technical errors stay English), server text on screens (analytics, sells-together, loss alerts, stock moves, desktop close-branch). Brief: `docs/multilingual/PHASE5-AGENT-BRIEF.md`. Not yet: partner invite + sign-in-email-changed emails, stored loss-alert messages, SMS, more languages | **BUILT** 2026-12-24 — apply migration 217 |

Phases 2 + 3 are what this client needs first. The client's Arabic reviewer checks phase 2's words before release.

## 7. What phase 1 shows today (for testing on dev)

1. Admin portal → the client → POS switches → turn on **"Languages (English + a second language)"**.
2. Dashboard → Settings → Business → **Languages**: choose Arabic; choose what screens start in; choose each printout.
3. The sidebar (and the phone's More menu, and the desktop manager sidebar) shows **العربية** / **English** — one tap
   switches this person's back office. The sidebar reads in Arabic at once; each page turns right to left as its words
   are moved (phase 4, §5.4b).
4. On the desktop till and the web POS the same button sits in the header, after the next sync. It switches that till only.
5. The POS screens (both POS) read in the chosen language; the back office follows page by page (phase 4).

## 8. Round 2: agreed with the owner, 2026-12-20

Owner decisions behind it:
- **The language follows the cashier, not the owner.** The cashier picks it with one tap at any moment (today English,
  tomorrow Arabic, or to suit the customer in front of them). The owner never sets a cashier's language.
- **Every menu level reads in the second language:** menus, categories, products, choice groups and options.
- **Nothing is named after Arabic in particular.** Columns and fields follow the business's own second language.

| # | Item | Status |
|---|---|---|
| R2.1 | **Menu upload with second-language columns.** `name_<language>`, `category_<language>`, `menu_<language>` (Products tab) and `group_<language>`, `option_<language>` (Upgrades & Spices tab), named after the business's second language in the downloaded template (`name_arabic`, `name_kiswahili`; `swahili`, `ar`, `sw` also read). A neutral `name_second` also works. A column for another language (or English, or any language while none is switched on) is refused before anything is sent. Blank = leave the name alone, DELETE = clear it; a re-uploaded option keeps its second name. Refused while ZapTill's switch is off, like the editors. Code: `packages/core/src/menuImportNames.ts`, `MenuUpload.tsx`, `/api/products/bulk`, `/api/variants/bulk`. Not on the desktop's own CSV import (names come in through the dashboard upload or the desktop editors). | BUILT |
| R2.2 | **The menu's second names are always in the current second language.** Changing the second language while names exist, the cloud answers 409 `MENU_NAMES_OTHER_LANGUAGE` (how many, in which language); the Languages page asks "Remove them and change" / "Keep the language", and only on confirm are they cleared (one statement, `clear_menu_second_names`) and the language saved. "None" never asks and keeps the names. `menu_names_language` (kept by the cloud, never written by a client) remembers the names' language across a "none". Simpler than tagging every name: no new column on six tables, no POS change. | BUILT |
| R2.3 | **The language follows the cashier.** The POS opens in the signed-in cashier's own last tap (`useLanguagePerson`: desktop App, web POSAuthProvider). The POS's own last tap is the fallback (the PIN pad, a cashier who never tapped). No setup by anyone. The dashboard keeps each user's own choice and never reads a POS's tap. Also fixed: the Android Shop POS had no language provider (always English); it now reads the web POS's. | BUILT |
| R2.4 | **Menus get a second name** (Food, Drinks…): migration 216, the menus editor, the menu bar, "All Food", the panel headings and the chosen-menu chip on both POS; desktop local schema 80 (the same step as phase 3, not yet released), whole pull, single change, branch server. "Other" (categories in no menu) is now a translated word. | BUILT |
| R2.5 | **The business's name in its second language, above the English one** (client, 2026-12-21: their menu and logo read "اليمن للمندي" over "AL YEMEN AL MANDI"; "below the logo they have their arabic name above their english name"). The owner types it in Settings › Business › Languages (shown only with a second language). Shown above the English name on the desktop PIN screen, the web POS / Android Shop POS sign-in (and the business's own sign-in address), and the browser receipt; **printed** above the English name on the desktop's thermal receipt and its test print. `business_settings.business_name_second`: **no migration** (the `business_` prefix already reaches every POS by the look topic); kept offline on the desktop and relayed by the branch server. Only while a second language is in force. The web / Android thermal receipt draws the Arabic name as an image on the page's canvas, like its other Arabic lines (dashboard escposRenderer `typedCentred`, §5.3); if drawing fails, that line prints in English. Test: `tests/business-names.test.mjs`. The client's logo was also redrawn from the photos: `C:\swiftpos\client-menus\al-yemen-al-mandi\`. Moved to Settings › Branding by R2.6. | BUILT |
| R2.6 | **The order the names show in, and ZapTill sets the second language** (owner, 2026-12-21). (a) Settings › Branding › **Your name**: the name in the second language (moved here from Languages) and **Show**: "{language} above English" (default), "English above {language}", "English only", "{language} only", "Logo only" (the logo carries the name; where no logo shows, both names show, so the business is never unnamed). **One order** for every screen and the printed receipt (owner: "They should share the name order"): the desktop PIN screen, the web POS / Shop POS sign-in, the business's own sign-in address (the public tenant answer carries the lines, so a new device is right before its first sale), the browser receipt, and the customer receipt on every printer. One rule, `@zaptill/core/languages` `businessNameLines`; the receipt gets the lines ready-made (`BusinessConfig.nameLines`). Each printout's language stays the owner's, per printout (receipt, kitchen, dispatch), in Settings › Business › Languages; kitchen and dispatch tickets never carry the name. `business_settings.business_name_order`: **no migration** (look topic). (b) The **second language is set in the admin portal** (Features, under the Languages switch: `GET /api/admin/clients/:id/languages`, `PUT …/second-language`, audited `languages.second`); the R2.2 question about menu names moved there with it (`lib/secondLanguage.ts`). The owner's route refuses `second_language` (403 `ADMIN_SETS`); their Languages page shows it read-only. Web / Android thermal: "{language} only" draws the name in that language, and prints the English name only if drawing fails. Test: `tests/business-names.test.mjs`. | BUILT |
| R2.7 | **The Android set-up screens** (owner, 2026-12-27): start-up, Welcome slides, device type, mode home, updates, Shop POS join and the device/printer page, in Arabic and Kiswahili (`words/device.ts`, `pos.device`). Before the tablet joins no business language is known, so these follow the **phone's own language** (`deviceSecondLanguage`: Arabic or Kiswahili when the phone is set to it, else English) with the usual toggle back to English; once joined, the POS's cached languages. The printer test ticket stays English. Test: `tests/i18n-android-device.test.mjs`. The website now says ZapTill is multilingual (Features › Staff, home FAQ). | BUILT |

Migration 216 must be applied before the menu names or the language-change check are used (the check answers a clear error until then). Test: `tests/i18n-round2.test.mjs`.

Waiting for the owner's go (not part of round 2):
- DONE 2026-12-27: the unused files found 2026-12-20 are deleted (desktop NewCustomerModal, PrintersTab with printKOT and
  printDispatcher and the dead description lines in ticketLines and the 55 printing words only it used, web ParkingPOS,
  server refreshGrace and roleTier with their tests); the live printing keeps its guards (scripts/test-print-resilience.mjs
  4b, shared/printing's tests).
- Owner phone: the Email schedule can't be reached (the phone Settings list in SettingsPhone.tsx is not routed).

Later, only when a client asks: a POS choosing among several languages (English + Arabic + French at once: a name
per language per dish); reviewers correcting words from the admin portal; a word list exported to a spreadsheet for the
reviewer.
