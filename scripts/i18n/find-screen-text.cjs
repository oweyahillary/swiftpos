/**
 * find-screen-text.cjs — lists the English a screen file still shows outside a word list (multilingual phase 2b):
 * JSX text, and the words in title / placeholder / aria-label / label attributes and in a few message calls.
 *
 *   node scripts/i18n/find-screen-text.cjs <file.tsx> [...]          one line per piece: file:line  text
 *   node scripts/i18n/find-screen-text.cjs --count <file.tsx> [...]  the number per file
 *
 * A tool for moving screens to words, not a CI gate (tests/i18n-screens.test.mjs is the gate).
 */
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '../../apps/server/node_modules/typescript'));

const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'label', 'alt', 'hint', 'subtitle', 'heading', 'confirmLabel', 'cancelLabel', 'emptyText', 'message', 'description']);
const CALLS = new Set(['toast', 'alert', 'confirm', 'setError', 'setErr', 'setMsg', 'setMessage', 'setNotice', 'setNote', 'setStatus', 'showToast', 'notify', 'fail', 'say', 'setWarn', 'setInfo']);
const WORDY = /[A-Za-z]{2,}/;
// An argument reads as words to a person: two words in a row, or one capitalised word ending a sentence.
const SENTENCE = /[A-Za-z]{2,}[,.]? [A-Za-z]{2,}|^[A-Z][a-z]{2,}[.…!?]?$/;
// Calls whose strings are code, not words (keys, paths, selectors, logs, tests).
const SKIP_CALLEE = /^(console\.|.*\.(includes|startsWith|endsWith|test|match|replace|split|querySelector\w*|getItem|setItem|removeItem|addEventListener|removeEventListener|get|has|indexOf)$|t$|w$|say$|lookup$|require$|import$|fetch$|api\w*$|.*Api\.|posApi\.|new RegExp|RegExp$|cn$|clsx$|classNames$)/;

function scan(file) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const at = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n) => {
    if (ts.isJsxText(n)) {
      const text = n.getText(sf).replace(/\s+/g, ' ').trim();
      if (WORDY.test(text)) out.push([at(n), 'text', text]);
    } else if (ts.isJsxAttribute(n) && n.initializer) {
      const name = n.name.getText(sf);
      let lit = n.initializer;
      if (ts.isJsxExpression(lit) && lit.expression) lit = lit.expression;
      if (ATTRS.has(name) && (ts.isStringLiteral(lit) || ts.isNoSubstitutionTemplateLiteral(lit) || ts.isTemplateExpression(lit))) {
        const text = lit.getText(sf).slice(1, -1);
        if (WORDY.test(text)) out.push([at(n), name, text]);
      }
    } else if (ts.isCallExpression(n)) {
      const callee = n.expression.getText(sf).split('.').pop();
      if (CALLS.has(callee)) for (const a of n.arguments) {
        if ((ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a) || ts.isTemplateExpression(a)) && WORDY.test(a.getText(sf))) {
          out.push([at(a), `${callee}()`, a.getText(sf).slice(1, -1)]);
        }
      }
    } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) && n.parent
      && ts.isCallExpression(n.parent) && n.parent.arguments.includes(n) && SENTENCE.test(n.getText(sf).slice(1, -1))
      && !SKIP_CALLEE.test(n.parent.expression.getText(sf))) {
      out.push([at(n), 'arg', n.getText(sf).slice(1, -1)]);   // fill(a, 'The customer typed these…'), setNote('…')
    } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && n.parent
      && (ts.isConditionalExpression(n.parent) || ts.isBinaryExpression(n.parent)) && /\s|^[A-Z][a-z]/.test(n.text) && WORDY.test(n.text)
      && !/^[a-z-]+(\s[a-z0-9:/\[\]#.-]+)*$/.test(n.text)) {
      out.push([at(n), 'expr', n.text]);   // 'Open' : 'Closed' — words picked in code (class names filtered out)
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const args = process.argv.slice(2);
const count = args[0] === '--count';
for (const f of count ? args.slice(1) : args) {
  const found = scan(f);
  if (count) console.log(String(found.length).padStart(5), f);
  else for (const [line, kind, text] of found) console.log(`${f}:${line}  [${kind}]  ${text}`);
}
