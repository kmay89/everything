// Export each chapter of read.html as clean plain text for pasting/uploading
// into NotebookLM (podcast / Audio Overview sources).
//
//   node export-notebooklm.mjs            → tools/dist/notebooklm/*.txt
//
// Per chapter: title, subtitle, section headings and prose. Citation markers,
// section-link glyphs and reader chrome are dropped; equations become their
// LaTeX source; figures become a "[Figure: …]" note (title + caption).
// Each chapter's Sources list is written separately under sources/ so it can
// be added (or left out) as its own source.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist', 'notebooklm');
const doc = new JSDOM(readFileSync(join(here, '..', 'read.html'), 'utf8')).window.document;
const BOOK = 'Everything That Glows', AUTHOR = 'Karl Meves';

const squash = s => s.replace(/[​⁡]/g, '').replace(/\s+/g, ' ').trim();

// Inline text of a node: no citations/§ links, math → LaTeX.
function inline(node) {
  const n = node.cloneNode(true);
  n.querySelectorAll('sup.cite, a.sec-link, a.backref').forEach(e => e.remove());
  n.querySelectorAll('.katex').forEach(k => {
    const tex = k.querySelector('annotation[encoding="application/x-tex"]');
    k.replaceWith(doc.createTextNode(' ' + (tex ? tex.textContent : '(equation)') + ' '));
  });
  return squash(n.textContent).replace(/ ([,.;:!?)])/g, '$1');
}

function blocks(root) {
  const lines = [];
  for (const el of root.children) {
    const tag = el.tagName.toLowerCase();
    if (/^h[2-4]$/.test(tag)) lines.push('#'.repeat(+tag[1]) + ' ' + inline(el));
    else if (tag === 'hr') continue;
    else if (tag === 'figure') {
      const title = el.querySelector('svg > title'), cap = el.querySelector('figcaption');
      lines.push('[Figure: ' + [title, cap].filter(Boolean).map(inline).join(' Caption: ') + ']');
    }
    else if (tag === 'ul' || tag === 'ol')
      [...el.children].forEach((li, i) => lines.push((tag === 'ol' ? `${i + 1}. ` : '- ') + inline(li)));
    else if (tag === 'blockquote') lines.push(...blocks(el).map(l => '> ' + l));
    else if (tag === 'div' || tag === 'section') lines.push(...blocks(el));
    else if (el.querySelector('.katex-display')) lines.push('Equation: ' + inline(el));
    else { const t = inline(el); if (t) lines.push(t); }
  }
  return lines;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'sources'), { recursive: true });
const write = (name, lines) => {
  const text = lines.join('\n\n') + '\n';
  writeFileSync(join(out, name), text);
  return text.split(/\s+/).length;
};
const report = [];

const fw = doc.querySelector('#foreword');
report.push(['00-foreword.txt', write('00-foreword.txt',
  [`${BOOK} — Foreword`, `by ${AUTHOR}`, ...blocks(fw).filter(l => l !== 'Foreword')])]);

const chapters = [...doc.querySelectorAll('section.chapter')];
const all = [];
chapters.forEach((ch, i) => {
  const num = String(i + 1).padStart(2, '0'), slug = ch.id.replace(/^ch-/, '');
  const title = inline(ch.querySelector('h1')), sub = ch.querySelector('.subtitle');
  const body = [
    `# Chapter ${i + 1}: ${title}`,
    ...(sub ? [inline(sub)] : []),
    `From "${BOOK}" by ${AUTHOR} — chapter ${i + 1} of ${chapters.length}.`,
    ...blocks(ch.querySelector('.prose')),
  ];
  const name = `${num}-${slug}.txt`;
  report.push([name, write(name, body)]);
  all.push(...body);
  const src = doc.querySelector(`#${slug}-sources ol.sources`);
  if (src) write(`sources/${num}-${slug}-sources.txt`, [
    `Sources for Chapter ${i + 1}: ${title} (${BOOK})`,
    ...[...src.children].map(li => `${li.getAttribute('value')}. ${inline(li)}`),
  ]);
});
write('all-chapters.txt', all);

for (const [n, w] of report) console.log(`${n.padEnd(28)} ${String(w).padStart(6)} words`);
console.log(`→ ${out}`);
