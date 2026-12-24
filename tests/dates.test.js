import test from 'node:test';
import assert from 'node:assert/strict';
import { findDates, findTimes, resolveYear } from '../src/dates.js';

const md = (line, order) => findDates(line, order).map((d) => [d.month, d.day, d.year, d.endDay]);

test('finds month-name dates with weekday, ordinal and year', () => {
  assert.deepEqual(md('Homework 1 due Friday, September 11th at 11:59 pm'), [[9, 11, null, null]]);
  assert.deepEqual(md('Updated Sept. 12, 2026'), [[9, 12, 2026, null]]);
  assert.deepEqual(md('Exam on 6 October 2026'), [[10, 6, 2026, null]]);
});

test('the weekday is part of the matched span', () => {
  const [d] = findDates('Final exam: Thursday, December 17, 8:00 AM');
  assert.equal('Final exam: Thursday, December 17, 8:00 AM'.slice(d.index, d.end), 'Thursday, December 17');
});

test('finds numeric and ISO dates', () => {
  assert.deepEqual(md('HW 2 due 9/25 by 5pm'), [[9, 25, null, null]]);
  assert.deepEqual(md('due 09/25/26'), [[9, 25, 2026, null]]);
  assert.deepEqual(md('due 2026-09-25'), [[9, 25, 2026, null]]);
  assert.deepEqual(md('due 25/9', 'dmy'), [[9, 25, null, null]]);
});

test('reads same-month ranges', () => {
  assert.deepEqual(md('No class Nov 23-27'), [[11, 23, null, 27]]);
});

test('ignores things that only look like dates', () => {
  assert.deepEqual(md('Available 24/7 in room 101/102'), []);
  assert.deepEqual(md('The exam is 1/3 of your grade'), []);
  assert.deepEqual(md('December 2026 schedule'), []);
  assert.deepEqual(md('you may 5 times resubmit'), []);
  assert.deepEqual(md('Feb 30 is not a date'), []);
});

test('finds several dates on one line', () => {
  assert.deepEqual(md('Midterms: Oct 6 and Nov 10'), [
    [10, 6, null, null],
    [11, 10, null, null],
  ]);
});

test('finds times', () => {
  const t = (s) => findTimes(s).map((x) => [x.start, x.endTime]);
  assert.deepEqual(t('at 11:59 pm'), [['23:59', null]]);
  assert.deepEqual(t('by 5pm'), [['17:00', null]]);
  assert.deepEqual(t('7:00-9:00 PM'), [['19:00', '21:00']]);
  assert.deepEqual(t('11-1 pm'), [['11:00', '13:00']]);
  assert.deepEqual(t('8:00 a.m. to 10:00 a.m.'), [['08:00', '10:00']]);
  assert.deepEqual(t('due at noon'), [['12:00', null]]);
  assert.deepEqual(t('by midnight'), [['23:59', null]]);
  assert.deepEqual(t('submit by 23:59'), [['23:59', null]]);
  assert.deepEqual(t('5 amazing facts'), []);
});

test('resolves a missing year from the term', () => {
  const fall = { term: { season: 'fall', year: 2026 } };
  assert.equal(resolveYear(9, 11, null, fall), 2026);
  assert.equal(resolveYear(1, 8, null, fall), 2027);
  assert.equal(resolveYear(12, 1, null, { term: { season: 'winter', year: 2027 } }), 2026);
  assert.equal(resolveYear(3, 1, null, { term: { season: 'spring', year: 2027 } }), 2027);
  assert.equal(resolveYear(3, 1, 2030, fall), 2030);
});

test('resolves a missing year from the reference date', () => {
  const ref = { referenceDate: new Date(2026, 11, 23) }; // 23 Dec 2026
  assert.equal(resolveYear(1, 15, null, ref), 2027);
  assert.equal(resolveYear(12, 10, null, ref), 2026);
  assert.equal(resolveYear(5, 1, null, ref), 2027);
});
