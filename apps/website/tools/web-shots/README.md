# web-shots: the ZapTill web app on demo data

Films and screenshots of the real web app (`apps/dashboard`: the owner's dashboard and the web POS) for the training
videos (`../training`, `SURFACE=web`). The web app's cloud is answered here, in Node, by the demo business. Nothing is
sent to dev or prod, and no account is used.

## Run the web app

From a checkout of `main` (the screens clients have), in `apps/dashboard`:

```bash
VITE_API_URL=http://api.demo.test VITE_SUPABASE_URL=http://sb.demo.test VITE_SUPABASE_ANON_KEY=demo-anon-key \
  npx vite --port 5190 --strictPort
```

`WEB_URL` overrides `http://localhost:5190`.

## How it fits together

- `open-web.cjs` opens a page and routes every request to `http://api.demo.test` (the cloud API) and `http://sb.demo.test`
  (Supabase sign-in) into `api/`. Signed in as the owner unless the scenario says `as: 'manager'` or `as: 'cashier'`.
  The page clock is the demo's today at 16:30.
- `demo/index.cjs` builds the business as the cloud's tables hold it, from a profile: `demo/hotels.cjs` (Mama Lishe
  Grill, two branches) or `demo/minimarts.cjs` (Kijani Basket, two branches). It adds five weeks of sales, shifts,
  expenses, customers and suppliers, all from a fixed seed.
- `api/<area>.cjs` hold the routes, each written from the real server route (`apps/server/src/routes/<area>.ts`), so
  every answer has the shape the screen reads. A module may keep its own demo data in `D.ext.<area>`.
  A call that no route answers is listed by the capture (`no demo route: ...`).
- `probe.cjs <biz> <path> [as] [out.png]` shows one screen and lists what it still asks for. In Git Bash, prefix
  `MSYS_NO_PATHCONV=1` so `/dashboard` is not turned into a Windows path.
