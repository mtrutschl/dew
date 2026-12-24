// Finds the grade breakdown ("Homework 25%, Final exam 25%, ...") in a syllabus.

const HEADER = /\b(grading|grade\s+breakdown|grade\s+distribution|evaluation|assessment|course\s+grade|final\s+grade|weights?)\b/i;
const CATEGORY = /\b(homework|hw|assignments?|problem\s+sets?|psets?|quiz(?:zes)?|exams?|mid-?terms?|finals?|projects?|labs?|participation|attendance|papers?|essays?|presentations?|discussions?|readings?|worksheets?|clickers?|recitation|reports?|portfolio|peer)\b/i;
const REJECT = /\b(late|penalt(?:y|ies)|per\s+day|each\s+day|deduct(?:ed|ion)?s?|extra\s+credit|bonus)\b/i;
// "90-100%" or "90% - 100%" is a letter-grade scale, not a weight.
const SCALE_RANGE = /\b\d{2,3}(?:\.\d+)?\s*%?\s*[-–—]\s*\d{2,3}(?:\.\d+)?\s*%/;
const PERCENT = /(\d{1,3}(?:\.\d+)?)\s*%/g;

/** Parse one line as "name + weight", or return null. */
export function parseWeightLine(raw) {
  const line = String(raw).replace(/\s+/g, ' ').trim();
  if (!line.includes('%') || line.length > 120) return null;
  if (REJECT.test(line) || SCALE_RANGE.test(line)) return null;

  let name;
  let weight;
  const percentFirst = /^\W*(\d{1,3}(?:\.\d+)?)\s*%\s*[:\-–—]?\s*(.+)$/.exec(line);
  if (percentFirst) {
    weight = +percentFirst[1];
    name = percentFirst[2];
  } else {
    const all = [...line.matchAll(PERCENT)];
    if (!all.length) return null;
    name = line.slice(0, all[0].index);
    weight = +all[all.length - 1][1]; // "Midterms (2 x 15%) 30%" -> 30
  }

  name = name
    .split('(')[0]
    .replace(/[\s.:\-–—|…_=]+$/, '')
    .replace(/^[\s•\-–—*·]+/, '')
    .replace(/^\d+[.)]\s+/, '');
  if (!/[a-z]{2}/i.test(name) || name.length > 60) return null;
  if (/^[A-F][+-]?$/.test(name)) return null;
  if (!(weight > 0 && weight <= 100)) return null;

  return { name, weight, category: CATEGORY.test(name), short: name.split(' ').length <= 4 && line.length <= 50 };
}

function take(candidates) {
  const items = [];
  let total = 0;
  const seen = new Set();
  for (const c of candidates) {
    const key = c.name.toLowerCase();
    if (seen.has(key) || total + c.weight > 100.5) continue;
    seen.add(key);
    items.push({ name: c.name, weight: c.weight });
    total += c.weight;
  }
  return { items, total: Math.round(total * 100) / 100 };
}

/**
 * @param {string[]} lines
 * @returns {{items:{name:string,weight:number}[], total:number, complete:boolean}}
 */
export function extractWeights(lines) {
  const candidates = [];
  lines.forEach((raw, line) => {
    const c = parseWeightLine(raw);
    if (c) candidates.push({ ...c, line });
  });

  const options = [];
  lines.forEach((raw, h) => {
    const text = String(raw).trim();
    if (text.length > 60 || text.includes('%') || !HEADER.test(text)) return;
    options.push(take(candidates.filter((c) => c.line > h && c.line <= h + 30 && (c.category || c.short))));
  });
  options.push(take(candidates.filter((c) => c.category)));

  let best = { items: [], total: 0 };
  for (const o of options) {
    if (o.items.length < 2) continue;
    const better =
      best.items.length < 2 ||
      Math.abs(100 - o.total) < Math.abs(100 - best.total) ||
      (Math.abs(100 - o.total) === Math.abs(100 - best.total) && o.items.length > best.items.length);
    if (better) best = o;
  }
  return { ...best, complete: best.items.length > 0 && Math.abs(best.total - 100) < 0.01 };
}
