// Date and time detection for free-form syllabus text.
// Everything here is pure and synchronous so it can be unit tested in Node.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY =
  '(?:\\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\\b\\.?,?\\s*)?';
const ORD = '(?:st|nd|rd|th)?';

// "Friday, September 11th", "Sept. 12, 2026", "Nov 23-27"
const MONTH_DAY = new RegExp(
  `${WEEKDAY}\\b${MONTH}\\b(?:\\.\\s*|\\s+)(\\d{1,2})(?!\\d)${ORD}` +
    `(?:\\s*[-–—]\\s*(\\d{1,2})${ORD}(?![\\d:/]|\\s*[ap]\\.?m))?(?:,?\\s+(20\\d{2})\\b)?`,
  'gi',
);
// "11 September 2026"
const DAY_MONTH = new RegExp(
  `${WEEKDAY}(?<![\\d/:.-])\\b(\\d{1,2})${ORD}\\s+${MONTH}\\b\\.?(?:,?\\s+(20\\d{2})\\b)?`,
  'gi',
);
// "9/25", "09/25/26"
const NUMERIC = new RegExp(
  `${WEEKDAY}(?<![\\d/.-])\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])(?!\\s+of\\b)`,
  'gi',
);
const ISO = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;

const monthNumber = (token) => MONTHS[token.slice(0, 3).toLowerCase()];
// "may" is also a common verb, so only accept it as a month when capitalised.
const plausibleMonthToken = (token) => token !== 'may';

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(year, month, day) {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function toISO(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Find every date mentioned in a single line.
 * @param {string} line
 * @param {'mdy'|'dmy'} order how to read numeric dates like 3/4
 * @returns {{index:number,end:number,month:number,day:number,year:number|null,endDay:number|null}[]}
 */
export function findDates(line, order = 'mdy') {
  const found = [];
  const add = (m, month, day, year, endDay, priority) => {
    if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return;
    if (day > daysInMonth(2024, month)) return; // 2024 is a leap year, so Feb 29 passes here
    if (endDay != null && !(endDay > day && endDay <= daysInMonth(2024, month))) endDay = null;
    found.push({ index: m.index, end: m.index + m[0].length, month, day, year: year ?? null, endDay: endDay ?? null, priority });
  };

  for (const m of line.matchAll(ISO)) add(m, +m[2], +m[3], +m[1], null, 0);
  for (const m of line.matchAll(MONTH_DAY)) {
    if (!plausibleMonthToken(m[1])) continue;
    add(m, monthNumber(m[1]), +m[2], m[4] ? +m[4] : null, m[3] ? +m[3] : null, 1);
  }
  for (const m of line.matchAll(DAY_MONTH)) {
    if (!plausibleMonthToken(m[2])) continue;
    add(m, monthNumber(m[2]), +m[1], m[3] ? +m[3] : null, null, 2);
  }
  for (const m of line.matchAll(NUMERIC)) {
    const [a, b] = [+m[1], +m[2]];
    const [month, day] = order === 'dmy' ? [b, a] : [a, b];
    let year = m[3] ? +m[3] : null;
    if (year != null && year < 100) year += 2000;
    add(m, month, day, year, null, 3);
  }

  // Keep the highest-priority match wherever two patterns overlap.
  found.sort((a, b) => a.priority - b.priority || a.index - b.index);
  const kept = [];
  for (const f of found) {
    if (!kept.some((k) => f.index < k.end && k.index < f.end)) kept.push(f);
  }
  return kept.sort((a, b) => a.index - b.index).map(({ priority, ...rest }) => rest);
}

/**
 * Pick a year for a date that was written without one.
 * Uses the detected term when there is one ("Fall 2026"), otherwise the year
 * that puts the date closest to the reference date.
 */
export function resolveYear(month, day, explicitYear, ctx = {}) {
  if (explicitYear) return explicitYear;
  const term = ctx.term;
  if (term?.year) {
    if (term.season === 'fall') return month <= 2 ? term.year + 1 : term.year;
    if (term.season === 'winter') return month >= 11 ? term.year - 1 : term.year;
    return term.year;
  }
  const ref = ctx.referenceDate ?? new Date();
  const refUTC = Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate());
  let best = ref.getFullYear();
  let bestDistance = Infinity;
  for (const year of [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1]) {
    const distance = Math.abs(Date.UTC(year, month - 1, day) - refUTC);
    if (distance < bestDistance) [best, bestDistance] = [year, distance];
  }
  return best;
}

const MER = '(a\\.?m\\.?|p\\.?m\\.?)';
const TIME_RANGE = new RegExp(
  `(?<![\\d:/])(\\d{1,2})(?::([0-5]\\d))?\\s*${MER}?\\s*(?:[-–—]|to)\\s*(\\d{1,2})(?::([0-5]\\d))?\\s*${MER}(?![a-z])`,
  'gi',
);
const TIME_SINGLE = new RegExp(`(?<![\\d:/])(\\d{1,2})(?::([0-5]\\d))?\\s*${MER}(?![a-z])`, 'gi');
const TIME_24H = /(?<![\d:/])([01]?\d|2[0-3]):([0-5]\d)(?![\d:]|\s*[ap]\.?m)/gi;
const TIME_WORD = /\b(noon|midnight)\b/gi;

const isPM = (mer) => /^p/i.test(mer);
const to24 = (hour, pm) => (hour % 12) + (pm ? 12 : 0);
const hhmm = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

/**
 * Find clock times in a line. Mask dates out first so "Sep 12 - 2pm" is not
 * read as a 12-to-2 range.
 * @returns {{index:number,end:number,start:string,endTime:string|null}[]}
 */
export function findTimes(line) {
  const found = [];
  const add = (m, start, endTime, priority) =>
    found.push({ index: m.index, end: m.index + m[0].length, start, endTime, priority });

  for (const m of line.matchAll(TIME_RANGE)) {
    const [h1, h2] = [+m[1], +m[4]];
    if (h1 < 1 || h1 > 12 || h2 < 1 || h2 > 12) continue;
    const pm2 = isPM(m[6]);
    let pm1 = m[3] ? isPM(m[3]) : pm2;
    // "11-1 pm" means 11 am to 1 pm.
    if (!m[3] && to24(h1, pm1) > to24(h2, pm2)) pm1 = !pm1;
    add(m, hhmm(to24(h1, pm1), +(m[2] ?? 0)), hhmm(to24(h2, pm2), +(m[5] ?? 0)), 0);
  }
  for (const m of line.matchAll(TIME_SINGLE)) {
    const h = +m[1];
    if (h < 1 || h > 12) continue;
    add(m, hhmm(to24(h, isPM(m[3])), +(m[2] ?? 0)), null, 1);
  }
  for (const m of line.matchAll(TIME_24H)) {
    if (+m[1] >= 13) add(m, hhmm(+m[1], +m[2]), null, 2);
  }
  for (const m of line.matchAll(TIME_WORD)) {
    add(m, m[1].toLowerCase() === 'noon' ? '12:00' : '23:59', null, 2);
  }

  found.sort((a, b) => a.priority - b.priority || a.index - b.index);
  const kept = [];
  for (const f of found) {
    if (!kept.some((k) => f.index < k.end && k.index < f.end)) kept.push(f);
  }
  return kept.sort((a, b) => a.index - b.index).map(({ priority, ...rest }) => rest);
}

/** Replace the given spans with spaces, keeping every other character in place. */
export function maskSpans(line, spans) {
  let out = line;
  for (const s of spans) out = out.slice(0, s.index) + ' '.repeat(s.end - s.index) + out.slice(s.end);
  return out;
}
