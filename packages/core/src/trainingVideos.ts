/**
 * trainingVideos.ts — "Training videos" in Help: the public video library on the marketing website, opened from inside
 * the product so a cashier, manager or owner can watch how a task is done.
 *
 * The library has four parts plus a home page:
 *   /learn/desktop/restaurants/  /learn/desktop/minimarts/   — the desktop POS
 *   /learn/web/restaurants/      /learn/web/minimarts/       — the web dashboard and the web POS
 *   /learn/                                                  — the whole library
 *
 * Which part a business opens follows how it operates (businessTerms.ts types):
 *   restaurant, cafe                    → restaurants (tables, kitchen tickets, menus)
 *   retail, minimart, petrol_station    → minimarts   (scan or pick products, departments; a petrol station runs its shop
 *                                                      and forecourt sales as items, like a minimart)
 *   parking, other, not known yet       → the library home, where they pick what fits
 *
 * One module in packages/core (@zaptill/core/trainingVideos), used by the desktop POS's Help (opened in the system
 * browser) and the web's /help page (the dashboard, the web POS and the Android app, which opens it outside the app).
 */
import { businessTypeOf, type BusinessTypeKey } from './businessTerms';

/**
 * Where the library lives. The marketing website goes live on www later; until then the library is at
 * https://zaptill.pages.dev/learn — switch this one line if the links must work before www is live.
 */
export const TRAINING_VIDEOS_BASE_URL = 'https://www.zaptill.co.ke/learn';

export const TRAINING_VIDEOS_TITLE = 'Training videos';
export const TRAINING_VIDEOS_BLURB = 'Short videos for every task, step by step.';

/** Which app's videos: the desktop POS, or the web dashboard and web POS. */
export type TrainingApp = 'desktop' | 'web';
/** The library's series for a kind of business; null = the library home. */
export type TrainingSeries = 'restaurants' | 'minimarts';

const SERIES: Record<BusinessTypeKey, TrainingSeries | null> = {
  restaurant: 'restaurants',
  cafe: 'restaurants',
  retail: 'minimarts',
  minimart: 'minimarts',
  petrol_station: 'minimarts',
  parking: null,
  other: null,
};

/** The series a business of this type watches (null: none fits, or the type is not known yet). */
export function trainingSeriesFor(businessType: string | null | undefined): TrainingSeries | null {
  const t = businessTypeOf(businessType);
  return t ? SERIES[t] : null;
}

/** The address Help opens: the app's series for this business, or the library home. Always ends in "/". */
export function trainingVideosUrl(app: TrainingApp, businessType: string | null | undefined): string {
  const series = trainingSeriesFor(businessType);
  return series ? `${TRAINING_VIDEOS_BASE_URL}/${app}/${series}/` : `${TRAINING_VIDEOS_BASE_URL}/`;
}
