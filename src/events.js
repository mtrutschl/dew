// Turns syllabus lines into calendar events.
//
// The approach is deliberately simple and explainable: a line becomes an event
// when it contains a date and a word that marks it as something a student has
// to act on (exam, homework, due, ...). Every event keeps the source line so
// the user can check it before exporting.

import { findDates, findTimes, maskSpans, resolveYear, toISO, isValidDate, daysInMonth } from './dates.js';

// Order matters only for ties; otherwise the keyword that appears first wins.
const KINDS = [
  ['no-class', /\b(no\s+class(?:es)?|class\s+cancell?ed|holiday|break|recess|reading\s+day|thanksgiving|labor\s+day|memorial\s+day|mlk|martin\s+luther\s+king|juneteenth|veterans\s+day)\b/i],
  ['exam', /\b(mid-?terms?|exam(?:ination)?s?|finals?(?!\s+(?:project|paper|draft|report|presentation|grade|version|submission))|tests?)\b/i],
  ['quiz', /\bquiz(?:zes)?\b/i],
  ['project', /\b(projects?|proposal|presentation|milestone|demo|poster|capstone)\b/i],
  ['paper', /\b(paper|essay|draft|report|reflection|write-?up)\b/i],
  ['homework', /\b(homework|hw\s?#?\d*|assignments?|problem\s+set|pset\s?#?\d*|ps\s?#?\d+|mp\s?#?\d+|worksheet)\b/i],
  ['lab', /\blab(?:oratory)?\b/i],
];
// Only used when nothing above matches.
const FALLBACK_KINDS = [
  ['reading', /\b(readings?|read)\b/i],
  ['deadline', /\b(due|deadline|submit|submission|last\s+day)\b/i],
];

const LABELS = {
  exam: 'Exam',
  quiz: 'Quiz',
  project: 'Project',
  paper: 'Paper',
  homework: 'Homework',
  lab: 'Lab',
  reading: 'Reading',
  deadline: 'Deadline',
  'no-class': 'No class',
};
const DUE_KINDS = new Set(['homework', 'project', 'paper', 'lab', 'deadline']);

export const EVENT_KINDS = Object.keys(LABELS);

/** Decide what kind of event a piece of text describes, or null if none. */
export function classify(text) {
  let best = null;
  for (const [kind, re] of KINDS) {
    const m = re.exec(text);
    if (m && (best === null || m.index < best.index)) best = { kind, index: m.index };
  }
  if (best) return best.kind;
  for (const [kind, re] of FALLBACK_KINDS) if (re.test(text)) return kind;
  return null;
}

/** Look for "Fall 2026" style text near the top of the document. */
export function detectTerm(lines) {
  for (const line of lines.slice(0, 80)) {
    const m = /\b(fall|autumn|winter|spring|summer)\s+(?:semester\s+|quarter\s+|term\s+)?(20\d{2})\b/i.exec(line);
    if (m) {
      const season = m[1].toLowerCase();
      return { season: season === 'autumn' ? 'fall' : season, year: +m[2] };
    }
  }
  return null;
}

const NOT_A_SUBJECT = new Set(['FALL', 'SPRING', 'SUMMER', 'WINTER', 'AUTUMN', 'ROOM', 'RM', 'BLDG', 'HALL', 'SUITE', 'BOX', 'EXT', 'ZIP', 'PAGE', 'WEEK']);

/** Look for a course code such as "CS 374" near the top of the document. */
export function detectCourse(lines) {
  for (const line of lines.slice(0, 40)) {
    for (const m of line.matchAll(/\b([A-Z]{2,5})[ -]?(\d{3,4}[A-Z]?)\b/g)) {
      if (!NOT_A_SUBJECT.has(m[1])) return `${m[1]} ${m[2]}`;
    }
  }
  return null;
}

const CONNECTOR = '(?:is|are|will\\s+be|due|on|at|by|before|until|from|and|or|the|out)';
const TRAILING = new RegExp(`(?:^|[\\s,;:(-])${CONNECTOR}$`, 'i');
const LEADING = new RegExp(`^${CONNECTOR}(?=$|[\\s,;:)-])`, 'i');
const EDGE_PUNCT = /^[\s\-–—:;,.|/@]+|[\s\-–—:;,.|/@]+$/g;

function makeTitle(text, kind, order) {
  const dates = findDates(text, order);
  let rest = maskSpans(text, dates);
  rest = maskSpans(rest, findTimes(rest));
  let title = rest.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,;:)])/g, '$1').replace(/\(\s+/g, '(');
  let previous;
  do {
    previous = title;
    title = title.replace(EDGE_PUNCT, '');
    title = title.replace(TRAILING, '').replace(LEADING, '');
  } while (title !== previous);
  title = title.replace(/:\s*\(/, ' (').replace(/,\s*\(/, ' (');
  if (/^\([^()]*\)$/.test(title)) title = title.slice(1, -1);
  if (title.length > 90) title = `${title.slice(0, 87).trimEnd()}...`;
  if (!/[a-z]/i.test(title)) title = LABELS[kind];
  title = title[0].toUpperCase() + title.slice(1);
  if (DUE_KINDS.has(kind) && /\bdue\b/i.test(text) && !/\bdue\b/i.test(title)) title += ' due';
  return title;
}

const RANGE_JOIN = /^\s*(?:[-–—]|to|through|thru|until)\s*$/i;

/** Find dates in a clause, join "Sep 28 - Oct 2" into one range, and resolve years. */
function datesIn(clause, ctx) {
  const raw = findDates(clause, ctx.order);
  const merged = [];
  for (let i = 0; i < raw.length; i++) {
    const d = { ...raw[i] };
    const next = raw[i + 1];
    if (next && d.endDay == null && RANGE_JOIN.test(clause.slice(d.end, next.index))) {
      d.rangeEnd = next;
      d.end = next.end;
      i++;
    }
    merged.push(d);
  }
  const resolved = [];
  for (const d of merged) {
    const year = resolveYear(d.month, d.day, d.year ?? d.rangeEnd?.year, ctx);
    if (!isValidDate(year, d.month, d.day)) continue;
    const out = { index: d.index, end: d.end, date: toISO(year, d.month, d.day), endDate: null };
    if (d.endDay != null && d.endDay <= daysInMonth(year, d.month)) {
      out.endDate = toISO(year, d.month, d.endDay);
    } else if (d.rangeEnd) {
      const e = d.rangeEnd;
      let endYear = e.year ?? year;
      if (!e.year && (e.month < d.month || (e.month === d.month && e.day < d.day))) endYear += 1;
      if (isValidDate(endYear, e.month, e.day)) out.endDate = toISO(endYear, e.month, e.day);
    }
    resolved.push(out);
  }
  return resolved;
}

/** Split "A due Oct 20; B due Dec 8" so each part is handled on its own. */
function splitClauses(line, order) {
  if (findDates(line, order).length < 2) return [line];
  const clauses = [];
  for (const part of line.split(/\s*[;|]\s*/)) {
    if (!part) continue;
    if (clauses.length && findDates(part, order).length === 0) clauses[clauses.length - 1] += `; ${part}`;
    else if (clauses.length && findDates(clauses[clauses.length - 1], order).length === 0) clauses[clauses.length - 1] += `; ${part}`;
    else clauses.push(part);
  }
  return clauses;
}

function addClauseEvents(out, clause, dates, meta) {
  const { ctx } = meta;
  const times = findTimes(maskSpans(clause, dates));
  // A time belongs to the closest date written before it.
  const timeFor = new Map();
  for (const t of times) {
    let owner = dates[0];
    for (const d of dates) if (d.end <= t.index) owner = d;
    if (!timeFor.has(owner)) timeFor.set(owner, t);
  }

  const dateFirst = dates.length > 1 && dates[0].index <= 3;
  const clauseKind = classify(clause);

  for (let i = 0; i < dates.length; i++) {
    let d = dates[i];
    let text = clause;
    if (dates.length > 1) {
      text = dateFirst
        ? clause.slice(d.index, dates[i + 1]?.index ?? clause.length)
        : clause.slice(i ? dates[i - 1].end : 0, i === dates.length - 1 ? clause.length : d.end);
    }
    let kind = classify(text);

    // "Sep 21 HW1 out, due Sep 28": the task belongs to the later date.
    if (dateFirst && kind && dates[i + 1] && /\b(?:due|by|on|before)\W*$/i.test(text)) {
      const nextText = clause.slice(dates[i + 1].index, dates[i + 2]?.index ?? clause.length);
      if (!classify(nextText)) {
        d = dates[i + 1];
        i++;
      }
    }

    let title;
    if (kind) {
      // In a table row, name the event after the cell that describes it
      // rather than the whole row ("Homework 1 due", not "2 Limits Homework 1 due").
      const cell = dates.length === 1 ? meta.cells?.find((c) => classify(c) === kind) : null;
      title = makeTitle(cell ?? text, kind, ctx.order);
    } else if (clauseKind) {
      kind = clauseKind;
      title = makeTitle(clause, kind, ctx.order);
    } else {
      continue;
    }

    const t = timeFor.get(d);
    const allDay = !t || Boolean(d.endDate);
    out.push({
      course: meta.course,
      type: kind,
      title,
      date: d.date,
      endDate: d.endDate,
      time: allDay ? null : t.start,
      endTime: allDay ? null : t.endTime,
      allDay,
      confidence: 'high',
      source: meta.source,
      line: meta.lineNo + 1,
    });
  }
}

function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Extract events from the lines of one syllabus.
 * @param {string[]} lines
 * @param {{course?:string, term?:{season:string,year:number}|null, referenceDate?:Date, dateOrder?:'mdy'|'dmy'}} opts
 */
export function extractEvents(lines, opts = {}) {
  const ctx = {
    term: opts.term === undefined ? detectTerm(lines) : opts.term,
    referenceDate: opts.referenceDate ?? new Date(),
    order: opts.dateOrder ?? 'mdy',
  };
  const course = opts.course ?? detectCourse(lines) ?? '';
  const out = [];
  let anchor = null; // the date of a table-like row, for wrapped cells below it

  lines.forEach((raw, lineNo) => {
    const line = String(raw).replace(/\s+/g, ' ').trim();
    if (!line) return;

    let dated = 0;
    let firstDate = null;
    // Two or more spaces (or a tab) mark a column break in text taken from a PDF table.
    const cells = String(raw).split(/\t|\s{2,}/).map((c) => c.trim()).filter(Boolean);
    const clauses = splitClauses(line, ctx.order);
    for (const clause of clauses) {
      const dates = datesIn(clause, ctx);
      if (!dates.length) continue;
      if (dated === 0) firstDate = { ...dates[0], index: line.indexOf(clause) + dates[0].index };
      dated += dates.length;
      addClauseEvents(out, clause, dates, { course, lineNo, source: line, ctx, cells: clauses.length === 1 && cells.length >= 3 ? cells : null });
    }

    if (dated === 0) {
      // A short undated line right under a dated table row is probably a
      // wrapped cell from that row ("Quiz 1" under "2/2  Transport").
      if (anchor && lineNo - anchor.lineNo <= 2 && line.length <= 60 && !/[.!?]$/.test(line)) {
        const kind = classify(line);
        if (kind && kind !== 'reading' && kind !== 'no-class') {
          out.push({
            course,
            type: kind,
            title: makeTitle(line, kind, ctx.order),
            date: anchor.date,
            endDate: null,
            time: null,
            endTime: null,
            allDay: true,
            confidence: 'low',
            source: line,
            line: lineNo + 1,
          });
        }
      }
      return;
    }
    anchor = dated === 1 && line.length <= 80 && firstDate.index <= 8 ? { date: firstDate.date, lineNo } : null;
  });

  const seen = new Set();
  const unique = [];
  for (const e of out) {
    const key = `${e.date}|${e.type}|${e.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ id: fnv1a(`${e.course}|${key}`), ...e });
  }
  return unique.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
}
