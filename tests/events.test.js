import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSyllabus, extractEvents, classify } from '../src/index.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const ref = new Date(2027, 0, 10); // 10 Jan 2027
const find = (events, text) => events.find((e) => e.title.toLowerCase().includes(text.toLowerCase()));

test('classifies lines by what the student has to do', () => {
  assert.equal(classify('Midterm 1'), 'exam');
  assert.equal(classify('Final project presentations'), 'project');
  assert.equal(classify('Final exam'), 'exam');
  assert.equal(classify('Lab report 2 due'), 'lab');
  assert.equal(classify('Reading quiz 3'), 'quiz');
  assert.equal(classify('Read chapter 6'), 'reading');
  assert.equal(classify('Drop deadline'), 'deadline');
  assert.equal(classify('Sorting and searching'), null);
});

test('prose-style syllabus', () => {
  const { course, term, events } = parseSyllabus(fixture('cs374.txt'), { referenceDate: ref });
  assert.equal(course, 'CS 374');
  assert.deepEqual(term, { season: 'fall', year: 2026 });

  const hw1 = find(events, 'Homework 1');
  assert.equal(hw1.title, 'Homework 1 due');
  assert.equal(hw1.date, '2026-09-11');
  assert.equal(hw1.time, '23:59');
  assert.equal(hw1.type, 'homework');

  const hw2 = find(events, 'HW 2');
  assert.deepEqual([hw2.date, hw2.time], ['2026-09-25', '17:00']);

  const m1 = find(events, 'Midterm 1');
  assert.deepEqual([m1.date, m1.time, m1.endTime, m1.type], ['2026-10-06', '19:00', '21:00', 'exam']);

  const m2 = find(events, 'Midterm 2');
  assert.equal(m2.title, 'Midterm 2 (in class)');
  assert.deepEqual([m2.date, m2.allDay], ['2026-11-10', true]);

  const brk = find(events, 'Thanksgiving');
  assert.deepEqual([brk.type, brk.date, brk.endDate, brk.allDay], ['no-class', '2026-11-23', '2026-11-27', true]);

  const proposal = find(events, 'proposal');
  assert.deepEqual([proposal.date, proposal.type, proposal.title], ['2026-10-20', 'project', 'Project proposal due']);
  const project = find(events, 'final project');
  assert.deepEqual([project.date, project.type, project.title], ['2026-12-08', 'project', 'Final project due']);

  const final = find(events, 'Final exam');
  assert.deepEqual([final.date, final.time, final.endTime], ['2026-12-17', '08:00', '10:00']);

  // Class meeting times, office hours and "last updated" are not events.
  assert.equal(events.length, 8);
  assert.ok(events.every((e) => e.course === 'CS 374' && e.confidence === 'high'));
});

test('table-style syllabus with no stated term', () => {
  const { course, events } = parseSyllabus(fixture('biol210.txt'), { referenceDate: ref });
  assert.equal(course, 'BIOL 210');

  // Table rows are named after the cell that describes the task.
  const lab = find(events, 'Lab report 1');
  assert.deepEqual([lab.date, lab.type, lab.title], ['2027-01-26', 'lab', 'Lab report 1 due']);

  const exam = find(events, 'Exam 1');
  assert.deepEqual([exam.date, exam.title], ['2027-02-09', 'Exam 1']);

  // "Quiz 1" sits on its own line under the 2/2 row.
  const quiz = find(events, 'Quiz 1');
  assert.deepEqual([quiz.date, quiz.confidence], ['2027-02-02', 'low']);

  // "HW 3 out, due 3/2" belongs to the later date.
  const hw = find(events, 'HW 3');
  assert.equal(hw.date, '2027-03-02');
  assert.equal(events.filter((e) => e.type === 'homework').length, 1);

  const brk = find(events, 'Spring break');
  assert.deepEqual([brk.date, brk.endDate, brk.title], ['2027-03-09', '2027-03-13', 'Spring break']);

  // Plain lecture rows are skipped.
  assert.equal(find(events, 'Introduction'), undefined);
  assert.equal(find(events, 'Transport'), undefined);
});

test('one keyword shared by several dates', () => {
  const events = extractEvents(['Midterm exams: Oct 6 and Nov 10'], { term: { season: 'fall', year: 2026 } });
  assert.deepEqual(events.map((e) => [e.date, e.type, e.title]), [
    ['2026-10-06', 'exam', 'Midterm exams'],
    ['2026-11-10', 'exam', 'Midterm exams'],
  ]);
});

test('ranges that cross a month or a year', () => {
  const [a] = extractEvents(['Fall break: Sep 28 - Oct 2'], { term: { season: 'fall', year: 2026 } });
  assert.deepEqual([a.date, a.endDate], ['2026-09-28', '2026-10-02']);
  const [b] = extractEvents(['Winter break Dec 21 through Jan 4'], { term: null, referenceDate: new Date(2026, 11, 1) });
  assert.deepEqual([b.date, b.endDate], ['2026-12-21', '2027-01-04']);
});

test('duplicate lines produce one event', () => {
  const events = extractEvents(['Final exam: Dec 17', 'Final exam: Dec 17'], { term: { season: 'fall', year: 2026 } });
  assert.equal(events.length, 1);
});
