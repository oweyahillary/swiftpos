// ZapTill website: a fully static Astro site (no server, no adapter).
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { GUIDES } from './src/lib/guides.ts';
import { INDUSTRIES_PARKED } from './src/lib/site.ts';

// Night 3: a guide still in draft (src/lib/guides.ts) is left out of the sitemap, and so is the guides hub while every
// guide is a draft; the pages carry a robots noindex as well.
// Public scope (owner, 2026-12-17): nothing is parked now (INDUSTRIES_PARKED is empty), so every /for page is in the
// sitemap and indexable. The parked-list machinery stays so a vertical can be pulled back out of search in one place.
const drafts = GUIDES.filter((g) => g.status === 'draft').map((g) => `/guides/${g.slug}/`);
if (GUIDES.every((g) => g.status === 'draft')) drafts.push('/guides/');
// Pricing is off the public site (owner, 2026-11-12, reaffirmed 2026-12-17): the /pricing/ quote selector is unlinked
// from the site, kept out of the sitemap and noindexed (set in pricing.astro), so it is not discoverable in search.
const excluded = [...drafts, '/pricing/', ...INDUSTRIES_PARKED.map((i) => i.href)].map((p) => p.replace(/\/$/, ''));

export default defineConfig({
  site: 'https://www.zaptill.co.ke',
  output: 'static',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: [sitemap({ filter: (page) => !excluded.includes(new URL(page).pathname.replace(/\/$/, '')) })],
  devToolbar: { enabled: false },
});
