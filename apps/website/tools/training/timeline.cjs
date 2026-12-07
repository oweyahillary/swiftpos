// When each step of a lesson is on screen: shared by the render (the video and its subtitles) and the website (a step's
// "jump to" time and the subtitle track), so both always agree.
// Each step stays up long enough to read its subtitle (about 2.8 words a second, at least 3.2 s); a tap lands near the end
// of its step, then the next screen comes in.
const OPEN = 3.5, END = 3.5;

function timeline(L, src = () => null) {
  let t = OPEN;
  const steps = L.steps.map((s) => {
    const words = s.say.split(/\s+/).length;
    const dur = Math.min(8.5, Math.max(3.2, 1.4 + words / 2.8)) + (s.act === 'show' ? 0 : 0.6) + (s.hold || 0);
    const st = { ...s, src: src(s), t0: t, t1: t + dur, tap: t + dur - 0.7 };
    t += dur; return st;
  });
  return { ...L, steps, open: [0, OPEN], end: [t, t + END], dur: t + END };
}

// The subtitle cues: the lesson's place and title while the opening card shows, each step's words, then what comes next.
function cues(T) {
  const out = [[0.3, OPEN - 0.2, `${T.crumb}: ${T.title}`], ...T.steps.map((s) => [s.t0, s.t1 - 0.05, s.say])];
  if (T.next) out.push([T.end[0] + 0.3, T.dur - 0.2, `Next: ${T.next}`]);
  return out;
}
const stamp = (x, sep) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms % 1000).padStart(3, '0')}`; };
const srt = (T) => cues(T).map(([a, b, x], i) => `${i + 1}\n${stamp(a, ',')} --> ${stamp(b, ',')}\n${x}\n`).join('\n');
const vtt = (T) => 'WEBVTT\n\n' + cues(T).map(([a, b, x]) => `${stamp(a, '.')} --> ${stamp(b, '.')}\n${x}\n`).join('\n');

module.exports = { timeline, srt, vtt, OPEN, END };
