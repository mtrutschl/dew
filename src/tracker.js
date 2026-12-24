// Pure helpers behind the assignment tracker and the month calendar.
// Dates are ISO strings ("2027-02-05"), which compare correctly as text.

const pad = (n) => String(n).padStart(2, '0');
const toUTC = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const DAY = 86400000;

/** Today's date in the user's own time zone. */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, days) {
  return fromUTC(toUTC(iso) + days * DAY);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / DAY);
}

/** "today", "tomorrow", "in 3 days", "2 days ago", "in 3 weeks". */
export function relativeDue(date, today) {
  const n = daysBetween(today, date);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  const size = Math.abs(n);
  const amount = size < 14 ? `${size} days` : size < 60 ? `${Math.round(size / 7)} weeks` : `${Math.round(size / 30)} months`;
  return n > 0 ? `in ${amount}` : `${amount} ago`;
}

const byDue = (a, b) => (a.date + (a.time ?? '99:99')).localeCompare(b.date + (b.time ?? '99:99'));

/** Sort items into the tracker's sections. */
export function groupByDue(items, today) {
  const groups = { overdue: [], today: [], week: [], later: [], done: [] };
  const weekEnd = addDays(today, 7);
  for (const item of [...items].sort(byDue)) {
    const last = item.endDate ?? item.date;
    if (item.done) groups.done.push(item);
    else if (last < today) groups.overdue.push(item);
    else if (item.date <= today) groups.today.push(item);
    else if (item.date <= weekEnd) groups.week.push(item);
    else groups.later.push(item);
  }
  groups.done.reverse(); // most recent first
  return groups;
}

/**
 * The weeks shown for one month, padded to full weeks.
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} weekStart 0 for Sunday, 1 for Monday
 * @returns {{date:string, inMonth:boolean}[][]}
 */
export function monthGrid(year, month, weekStart = 0) {
  const first = Date.UTC(year, month - 1, 1);
  const lead = (new Date(first).getUTCDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = [];
  for (let offset = -lead; offset < daysInMonth; offset += 7) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const ms = first + (offset + i) * DAY;
      week.push({ date: fromUTC(ms), inMonth: new Date(ms).getUTCMonth() === month - 1 });
    }
    weeks.push(week);
  }
  return weeks;
}

/** Items that fall on a given day, including multi-day ones. */
export function itemsOnDay(items, iso) {
  return items.filter((i) => i.date <= iso && iso <= (i.endDate ?? i.date)).sort(byDue);
}

/** Add incoming items that are not already present (matched by id). */
export function mergeItems(existing, incoming) {
  const ids = new Set(existing.map((i) => i.id));
  const fresh = [];
  for (const item of incoming) {
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    fresh.push(item);
  }
  return { items: [...existing, ...fresh], added: fresh.length };
}

/** How much of the trackable work is done. */
export function progress(items) {
  const tasks = items.filter((i) => i.type !== 'no-class');
  return { done: tasks.filter((i) => i.done).length, total: tasks.length };
}
