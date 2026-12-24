import test from 'node:test';
import assert from 'node:assert/strict';
import { todayISO, addDays, daysBetween, relativeDue, groupByDue, monthGrid, itemsOnDay, mergeItems, progress } from '../src/tracker.js';

test('date helpers', () => {
  assert.equal(todayISO(new Date(2027, 1, 5, 23, 30)), '2027-02-05');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2027-02-27', '2027-03-02'), 3);
  assert.equal(daysBetween('2027-03-02', '2027-02-27'), -3);
});

test('relative due text', () => {
  const today = '2027-02-05';
  assert.equal(relativeDue('2027-02-05', today), 'today');
  assert.equal(relativeDue('2027-02-06', today), 'tomorrow');
  assert.equal(relativeDue('2027-02-04', today), 'yesterday');
  assert.equal(relativeDue('2027-02-08', today), 'in 3 days');
  assert.equal(relativeDue('2027-02-01', today), '4 days ago');
  assert.equal(relativeDue('2027-02-26', today), 'in 3 weeks');
  assert.equal(relativeDue('2027-05-13', today), 'in 3 months');
});

test('groups assignments by when they are due', () => {
  const items = [
    { id: 'late', date: '2027-02-01' },
    { id: 'now', date: '2027-02-05', time: '17:00' },
    { id: 'now-early', date: '2027-02-05', time: '09:00' },
    { id: 'soon', date: '2027-02-12' },
    { id: 'far', date: '2027-02-13' },
    { id: 'finished', date: '2027-02-01', done: true },
    { id: 'ongoing', date: '2027-02-03', endDate: '2027-02-06' },
  ];
  const g = groupByDue(items, '2027-02-05');
  const ids = (list) => list.map((i) => i.id);
  assert.deepEqual(ids(g.overdue), ['late']);
  assert.deepEqual(ids(g.today), ['ongoing', 'now-early', 'now']);
  assert.deepEqual(ids(g.week), ['soon']);
  assert.deepEqual(ids(g.later), ['far']);
  assert.deepEqual(ids(g.done), ['finished']);
});

test('month grid is padded to whole weeks', () => {
  const feb = monthGrid(2027, 2); // 1 Feb 2027 is a Monday
  assert.equal(feb.length, 5);
  assert.deepEqual(feb[0][0], { date: '2027-01-31', inMonth: false });
  assert.deepEqual(feb[0][1], { date: '2027-02-01', inMonth: true });
  assert.deepEqual(feb[4][6], { date: '2027-03-06', inMonth: false });
  assert.ok(feb.every((week) => week.length === 7));

  const mondayFirst = monthGrid(2027, 2, 1);
  assert.equal(mondayFirst.length, 4);
  assert.equal(mondayFirst[0][0].date, '2027-02-01');
  assert.equal(mondayFirst[3][6].date, '2027-02-28');

  assert.equal(monthGrid(2026, 8).length, 6); // starts on a Saturday, 31 days
});

test('finds items on a day, including multi-day ones', () => {
  const items = [
    { id: 'a', date: '2027-03-15', endDate: '2027-03-19' },
    { id: 'b', date: '2027-03-17', time: '10:00' },
    { id: 'c', date: '2027-03-20' },
  ];
  assert.deepEqual(itemsOnDay(items, '2027-03-17').map((i) => i.id), ['a', 'b']);
  assert.deepEqual(itemsOnDay(items, '2027-03-20').map((i) => i.id), ['c']);
});

test('merging skips items that are already tracked', () => {
  const merged = mergeItems([{ id: 'a', done: true }], [{ id: 'a' }, { id: 'b' }, { id: 'b' }]);
  assert.equal(merged.added, 1);
  assert.deepEqual(merged.items, [{ id: 'a', done: true }, { id: 'b' }]);
});

test('progress ignores days off', () => {
  assert.deepEqual(progress([{ done: true }, { done: false }, { type: 'no-class' }]), { done: 1, total: 2 });
});
