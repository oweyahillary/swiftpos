// The site swaps pages without a reload (Astro view transitions, <ClientRouter /> in layouts/Base.astro). A bundled page
// script runs once per visit, so one that only wires the page it first ran on leaves every later arrival dead: the /try
// tabs did nothing after a visitor came back to /try through the menu (owner, 2026-12-08). Every interactive script
// therefore sets itself up on astro:page-load, once per element, and an inline script may not stop itself with a
// visit-wide "already ran" flag (ProductVideo's old window.__pvReady did that).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.astro')) files.push(p);
  }
})(SRC);
const rel = (f) => path.relative(SRC, f).replace(/\\/g, '/');
const scripts = (src) => [...src.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => ({ attrs: m[1] || '', body: m[2] }));
// Data blocks (JSON, JSON-LD) are not code.
const isCode = (s) => !/type=["']application\//.test(s.attrs) && s.body.trim().length > 0;

test('the site uses page transitions (so this rule applies)', () => {
  assert.match(fs.readFileSync(path.join(SRC, 'layouts/Base.astro'), 'utf8'), /<ClientRouter \/>/);
});

test('every bundled page script sets itself up on astro:page-load', () => {
  const bad = [];
  for (const f of files) {
    for (const s of scripts(fs.readFileSync(f, 'utf8')).filter(isCode)) {
      if (/is:inline/.test(s.attrs)) continue;
      if (!/addEventListener\(\s*['"]astro:page-load['"]/.test(s.body)) bad.push(rel(f));
    }
  }
  assert.deepEqual(bad, [], `these scripts run once per visit and go dead on a second arrival: ${bad.join(', ')}`);
});

test('no inline script stops itself for the whole visit', () => {
  const bad = [];
  for (const f of files) {
    for (const s of scripts(fs.readFileSync(f, 'utf8')).filter(isCode)) {
      if (!/is:inline/.test(s.attrs)) continue;
      if (/if\s*\(\s*window\.__\w+\s*\)\s*return/.test(s.body)) bad.push(rel(f));
    }
  }
  assert.deepEqual(bad, [], bad.join(', '));
});

test('a script that leaves something running stops it when the page is left', () => {
  // The lesson's Up next countdown would otherwise open the next lesson over whatever page the visitor went to.
  const lesson = fs.readFileSync(path.join(SRC, 'pages/learn/[surface]/[biz]/[area]/[lesson].astro'), 'utf8');
  assert.match(lesson, /astro:before-swap/);
  assert.match(lesson, /stoppers\.add\(\(\) => \{ window\.clearInterval\(timer\)/);
});
