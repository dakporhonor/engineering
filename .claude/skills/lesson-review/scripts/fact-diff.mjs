// Compares the facts in two versions of a lesson: frontmatter, numbers,
// quoted text, links, inline code, headings and rubric points.
// Usage: node fact-diff.mjs <before.md> <after.md>
// Exit 0 when every fact in <before> is still in <after> and nothing new
// appeared; exit 1 otherwise, listing what was lost and what was added.
import { readFileSync } from 'node:fs';

const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) {
  console.error('usage: node fact-diff.mjs <before.md> <after.md>');
  process.exit(2);
}

function facts(text) {
  const out = new Map();
  const add = (kind, value) => {
    const key = `${kind}: ${value.trim()}`;
    out.set(key, (out.get(key) ?? 0) + 1);
  };
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  if (fm) for (const line of fm[1].split('\n')) if (line.trim()) add('frontmatter', line);
  const body = fm ? text.slice(fm[0].length) : text;

  for (const m of body.matchAll(/^#{1,6} .+$/gm)) add('heading', m[0]);
  // Rubric lines end in "— <points>".
  for (const m of body.matchAll(/^- .+ — \d+$/gm)) add('rubric', m[0]);
  // Fenced blocks (diagrams, code) must survive byte for byte; compare them whole.
  const prose = body.replace(/^```[\s\S]*?^```$/gm, (block) => {
    add('fenced block', block.replace(/\s+/g, ' '));
    return '';
  });
  // Re-wrapping a paragraph must not count as a change: compare each paragraph
  // with its line breaks collapsed. Quotes and code never span paragraphs.
  for (const para of prose.split(/\n\s*\n/)) {
    const flat = para.replace(/\s+/g, ' ');
    for (const m of flat.matchAll(/https?:\/\/[^\s)>]+/g)) add('link', m[0]);
    for (const m of flat.matchAll(/`[^`]+`/g)) add('code', m[0]);
    // Quoted source text: "…" or “…” of at least three words.
    for (const m of flat.matchAll(/["“]([^"”]{12,300})["”]/g)) if (m[1].trim().split(/\s+/).length >= 3) add('quote', m[1]);
    // Numbers with their unit, e.g. "45 minutes", "99.9%", "8.76 hours". List markers are skipped.
    const text = flat.replace(/(^|\s)\d+\.\s/g, '$1');
    for (const m of text.matchAll(/\b\d[\d,.]*\d(?:\s?(?:%|ns|ms|MB|GB|TB|KB|minutes?|hours?|days?|seconds?|years?|a second|a day|×))?|\b\d(?:\s?(?:%|ns|ms|MB|GB|TB|KB|minutes?|hours?|days?|seconds?|years?|a second|a day|×))?/g)) {
      add('number', m[0]);
    }
  }
  return out;
}

const before = facts(readFileSync(beforePath, 'utf8'));
const after = facts(readFileSync(afterPath, 'utf8'));
const lost = [];
const added = [];
for (const [k, n] of before) if ((after.get(k) ?? 0) < n) lost.push(`${k}  (${n} → ${after.get(k) ?? 0})`);
for (const [k, n] of after) if ((before.get(k) ?? 0) < n) added.push(`${k}  (${before.get(k) ?? 0} → ${n})`);

if (lost.length) console.log(`LOST (${lost.length}) — restore, or justify each to the owner:\n  ${lost.join('\n  ')}`);
if (added.length) console.log(`ADDED (${added.length}) — each must come from the lesson's sources or be the lesson's own labelled example:\n  ${added.join('\n  ')}`);
if (!lost.length && !added.length) console.log('Facts unchanged.');
process.exit(lost.length || added.length ? 1 : 0);
