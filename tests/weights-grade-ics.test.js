import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractWeights, parseWeightLine, requiredScore, gradeTargets, buildICS, foldLine, linesFromTextItems } from '../src/index.js';

const lines = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8').split('\n');

test('parses single weight lines', () => {
  assert.deepEqual(parseWeightLine('Final exam ........ 25%'), { name: 'Final exam', weight: 25, category: true, short: true });
  assert.equal(parseWeightLine('Midterm 1 — 20%').name, 'Midterm 1');
  assert.equal(parseWeightLine('Midterms (2 x 15%) 30%').weight, 30);
  assert.equal(parseWeightLine('30% Exams').name, 'Exams');
  assert.equal(parseWeightLine('Late homework loses 10% per day.'), null);
  assert.equal(parseWeightLine('A 90-100%, B 80-89%'), null);
  assert.equal(parseWeightLine('A: 93%'), null);
});

test('finds the grade breakdown, label first', () => {
  const w = extractWeights(lines('cs374.txt'));
  assert.deepEqual(w.items, [
    { name: 'Homework', weight: 25 },
    { name: 'Quizzes', weight: 10 },
    { name: 'Midterm 1', weight: 20 },
    { name: 'Midterm 2', weight: 20 },
    { name: 'Final exam', weight: 25 },
  ]);
  assert.equal(w.total, 100);
  assert.equal(w.complete, true);
});

test('finds the grade breakdown, percent first', () => {
  const w = extractWeights(lines('biol210.txt'));
  assert.deepEqual(w.items.map((i) => [i.name, i.weight]), [
    ['Exams', 30],
    ['Lab reports', 20],
    ['Homework', 40],
    ['Participation', 10],
  ]);
  assert.equal(w.complete, true);
});

test('reports nothing when there is no breakdown', () => {
  assert.deepEqual(extractWeights(['Welcome to the course', 'Attendance is 100% required']).items, []);
});

test('required score on remaining work', () => {
  const components = [
    { name: 'Homework', weight: 25, score: 92 },
    { name: 'Midterm', weight: 35, score: 78 },
    { name: 'Final', weight: 40, score: null },
  ];
  const r = requiredScore(components, 90);
  // earned = 23 + 27.3 = 50.3; need 39.7 of the remaining 40 -> 99.25
  assert.equal(r.required, 99.25);
  assert.equal(r.achievable, true);
  assert.equal(r.currentAverage, 83.83);
  assert.equal(r.maxPossible, 90.3);
  assert.equal(requiredScore(components, 95).achievable, false);
  assert.equal(requiredScore(components, 50).secured, true);
  assert.equal(gradeTargets(components).B.required, 74.25);
});

test('required score when weights do not sum to 100', () => {
  const r = requiredScore([{ name: 'A', weight: 30, score: 80 }, { name: 'B', weight: 20, score: null }], 80);
  assert.equal(r.totalWeight, 50);
  assert.equal(r.required, 80);
});

test('writes valid calendar entries', () => {
  const now = new Date(Date.UTC(2026, 7, 1, 12, 0, 0));
  const ics = buildICS(
    [
      { id: 'a1', course: 'CS 374', title: 'Homework 1 due', type: 'homework', date: '2026-09-11', time: '23:59', endTime: null, allDay: false, source: 'x; y, z' },
      { id: 'b2', course: 'CS 374', title: 'Midterm 1', type: 'exam', date: '2026-10-06', time: '19:00', endTime: '21:00', allDay: false },
      { id: 'c3', course: 'CS 374', title: 'No class', type: 'no-class', date: '2026-11-23', endDate: '2026-11-27', allDay: true },
      { id: 'd4', course: '', title: 'Quiz', type: 'quiz', date: '2026-12-31', time: '23:30', endTime: null, allDay: false },
    ],
    { now, reminders: true },
  );
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.split('BEGIN:VEVENT').length - 1, 4);
  assert.ok(ics.includes('DTSTAMP:20260801T120000Z'));
  // deadline: the half hour ending at the due time
  assert.ok(ics.includes('DTSTART:20260911T232900\r\nDTEND:20260911T235900'));
  assert.ok(ics.includes('SUMMARY:CS 374: Homework 1 due'));
  assert.ok(ics.includes('DESCRIPTION:From the syllabus: "x\\; y\\, z"'));
  // exam with a stated end
  assert.ok(ics.includes('DTSTART:20261006T190000\r\nDTEND:20261006T210000'));
  // multi-day all-day event: DTEND is the day after the last day
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261123\r\nDTEND;VALUE=DATE:20261128'));
  // a one-hour quiz that crosses midnight and the year
  assert.ok(ics.includes('DTSTART:20261231T233000\r\nDTEND:20270101T003000'));
  assert.ok(ics.includes('TRIGGER:-PT15H'));
  assert.ok(ics.includes('TRIGGER:-P1D'));
});

test('folds long lines at 75 octets', () => {
  const folded = foldLine(`SUMMARY:${'é'.repeat(100)}`);
  const encoder = new TextEncoder();
  for (const part of folded.split('\r\n')) assert.ok(encoder.encode(part).length <= 75);
  assert.equal(folded.replaceAll('\r\n ', ''), `SUMMARY:${'é'.repeat(100)}`);
});

test('rebuilds rows from positioned PDF text', () => {
  const item = (str, x, y, width) => ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10 });
  const rows = linesFromTextItems([
    item('Exam 1', 200, 500, 30),
    item('2/9', 100, 500.5, 15),
    item('Week', 50, 700, 22),
    item('Date', 100, 700, 20),
    item('4', 50, 500, 5),
    item('Home', 50, 400, 24),
    item('work', 74, 400, 20),
  ]);
  assert.deepEqual(rows, ['Week  Date', '4  2/9  Exam 1', 'Homework']);
});
