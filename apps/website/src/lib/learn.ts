/**
 * The /learn pages: the training video libraries, from src/data/learn.json (written by
 * tools/training/export-learn.cjs from the training catalogue; re-run it when the lessons change).
 *
 * Media (videos, subtitles, posters, sample spreadsheets) are referred to by key and served from MEDIA_BASE:
 * https://media.zaptill.co.ke on the live site (apps/website/media: its own Pages project, reading them from R2), or
 * another base for a preview, e.g. PUBLIC_MEDIA_BASE=http://localhost:4400 with tools/training/serve-media.cjs running.
 */
import data from '../data/learn.json';

export interface LessonLink { id: string; title: string; path: string; crumb: string }
export interface Lesson {
  id: string;
  title: string;
  slug: string;
  path: string;
  area: string;
  areaSlug: string;
  item: string | null;
  crumb: string;
  n: number;
  order: number;
  duration: number;
  steps: { t: number; say: string }[];
  media: { video: string; vtt: string; poster: string };
  sample: { key: string; file: string } | null;
  prev: LessonLink | null;
  next: LessonLink | null;
}
export interface Item { label: string | null; slug: string | null; lessons: Lesson[] }
export interface Area { n: number; label: string; slug: string; items: Item[] }
export interface Library {
  key: string;
  surface: 'desktop' | 'web';
  biz: 'restaurants' | 'minimarts';
  path: string;
  surfaceLabel: string;
  surfaceBlurb: string;
  bizLabel: string;
  demo: string;
  lessonCount: number;
  duration: number;
  areas: Area[];
}

export const LIBRARIES = (data as { libraries: Library[] }).libraries;

/** Every lesson of a library, in watching order. */
export const lessonsOf = (lib: Library): Lesson[] =>
  lib.areas.flatMap((a) => a.items.flatMap((i) => i.lessons)).sort((a, b) => a.order - b.order);

/** The surfaces in the order the site offers them, each with its libraries. */
export const SURFACES = (['desktop', 'web'] as const).map((surface) => {
  const libs = LIBRARIES.filter((l) => l.surface === surface);
  return { surface, label: libs[0].surfaceLabel, blurb: libs[0].surfaceBlurb, libraries: libs };
});

export const MEDIA_BASE = String(import.meta.env.PUBLIC_MEDIA_BASE || 'https://media.zaptill.co.ke').replace(/\/+$/, '');
/** A media key as a URL the page can load. */
export const media = (key: string) => `${MEDIA_BASE}/${key}`;
/** The live address of a media key (structured data names the published files, whatever base a preview uses). */
export const mediaPublic = (key: string) => `https://media.zaptill.co.ke/${key}`;

/** 83.4 → "1:23". */
export function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** 2333 → "39 min"; 4000 → "1 h 7 min". */
export function minutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
/** 83.4 → "PT1M23S" (schema.org duration). */
export function isoDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `PT${Math.floor(s / 60) ? `${Math.floor(s / 60)}M` : ''}${s % 60}S`;
}

/** Cut a text to at most n characters at a word, with an ellipsis. */
export function clip(text: string, n: number): string {
  if (text.length <= n) return text;
  const cut = text.slice(0, n - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.–-]+$/, '') + '…';
}

/** The date the training videos were published (schema.org VideoObject uploadDate). */
export const UPLOAD_DATE = '2026-12-07';
