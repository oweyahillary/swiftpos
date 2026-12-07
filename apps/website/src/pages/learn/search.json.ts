// The lesson search index for /learn (read by src/components/learn/LessonSearch.astro when a visitor first searches):
// one entry per lesson with its title, where it sits, and the words of its steps.
import { LIBRARIES, lessonsOf, clock } from '../../lib/learn';

export function GET() {
  const entries = LIBRARIES.flatMap((lib) => lessonsOf(lib).map((L) => ({
    k: lib.key,
    l: `${lib.surfaceLabel} · ${lib.bizLabel}`,
    t: L.title,
    c: L.crumb,
    u: L.path,
    d: clock(L.duration),
    s: L.steps.map((s) => s.say),
  })));
  return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
