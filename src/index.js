import { extractEvents, detectCourse, detectTerm } from './events.js';
import { extractWeights } from './weights.js';

export { findDates, findTimes, resolveYear } from './dates.js';
export { extractEvents, detectCourse, detectTerm, classify, EVENT_KINDS } from './events.js';
export { extractWeights, parseWeightLine } from './weights.js';
export { requiredScore, gradeTargets } from './grade.js';
export { buildICS, foldLine } from './ics.js';
export { linesFromTextItems, extractPdfLines } from './pdf.js';

/**
 * Parse one syllabus.
 * @param {string|string[]} input the syllabus text, or its lines
 * @param {{course?:string, term?:object|null, referenceDate?:Date, dateOrder?:'mdy'|'dmy'}} opts
 */
export function parseSyllabus(input, opts = {}) {
  const lines = Array.isArray(input) ? input : String(input).split(/\r?\n/);
  const course = opts.course || detectCourse(lines) || '';
  const term = opts.term === undefined ? detectTerm(lines) : opts.term;
  return {
    course,
    term,
    events: extractEvents(lines, { ...opts, course, term }),
    weights: extractWeights(lines),
  };
}
export { todayISO, addDays, daysBetween, relativeDue, groupByDue, monthGrid, itemsOnDay, mergeItems, progress } from './tracker.js';
