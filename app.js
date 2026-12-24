import {
  parseSyllabus, buildICS, requiredScore, extractPdfLines,
  todayISO, relativeDue, groupByDue, monthGrid, itemsOnDay, mergeItems, progress,
} from './src/index.js';

const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const STORE_KEY = 'due:v1';
const THEME_KEY = 'due:theme';
const VIEWS = ['assignments', 'calendar', 'grades', 'import'];

const SAMPLE = `CS 225: Data Structures
Spring 2027
Lectures: Mon/Wed/Fri 11:00-11:50 AM

Grading
Machine problems: 30%
Labs: 10%
Midterm 1: 15%
Midterm 2: 15%
Final exam: 30%

Schedule
MP 1 due Friday, February 5 at 11:59 pm
Lab 3 report due 2/12 by 5pm
Midterm 1: Tuesday, February 23, 7:00-9:00 PM
MP 2 due March 5 at 11:59 pm
No class March 15-19 (spring break)
Midterm 2: Tuesday, April 6, 7:00-9:00 PM
Project proposal due April 16; final project due May 4
Final exam: Thursday, May 13, 1:30-4:30 PM`;

const TYPE_LABELS = {
  homework: 'Homework', exam: 'Exam', quiz: 'Quiz', project: 'Project', paper: 'Paper',
  lab: 'Lab', reading: 'Reading', deadline: 'Deadline', 'no-class': 'No class',
};

const $ = (id) => document.getElementById(id);

/** Tiny DOM builder. Text is always set as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child != null && child !== false) el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

// ---------- Saved data ----------
// Everything lives in this browser's localStorage. If storage is unavailable
// (some private modes), the app still works for the current visit.

function loadStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && Array.isArray(saved.items) && Array.isArray(saved.courses)) return saved;
  } catch { /* fall through to an empty store */ }
  return { items: [], courses: [] };
}
const store = loadStore();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* not saved this visit */ }
}

const courseNames = () =>
  [...new Set([...store.items.map((i) => i.course), ...store.courses.map((c) => c.name)].filter(Boolean))].sort();

// ---------- Theme ----------

$('theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* lasts for this visit only */ }
});

// ---------- Views ----------

const today = todayISO();
const ui = { view: null, docs: [], nextDocId: 1, calYear: +today.slice(0, 4), calMonth: +today.slice(5, 7) };

function show(view) {
  ui.view = VIEWS.includes(view) ? view : 'assignments';
  for (const section of document.querySelectorAll('[data-view]')) section.hidden = section.dataset.view !== ui.view;
  for (const tab of document.querySelectorAll('[data-tab]')) tab.classList.toggle('active', tab.dataset.tab === ui.view);
  if (location.hash.slice(1) !== ui.view) history.replaceState(null, '', `#${ui.view}`);
  renderAll();
}
for (const tab of document.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => show(tab.dataset.tab));
window.addEventListener('hashchange', () => show(location.hash.slice(1)));

function renderAll() {
  if (ui.view === 'assignments') renderTracker();
  if (ui.view === 'calendar') renderCalendar();
  if (ui.view === 'grades') renderGrades();
  if (ui.view === 'import') renderImport();
}

// ---------- Formatting ----------

const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const formatTime = (time) => {
  const [hh, mm] = time.split(':').map(Number);
  return timeFormat.format(new Date(Date.UTC(2000, 0, 1, hh, mm)));
};
const formatWhen = (item) => dayFormat.format(utc(item.date)) + (item.time ? `, ${formatTime(item.time)}` : '');

// ---------- Editor dialog ----------

const editor = $('editor');
let editing = null;
$('ed-type').append(...Object.entries(TYPE_LABELS).map(([value, label]) => h('option', { value }, label)));

function openEditor(item, defaults = {}) {
  editing = item ?? null;
  const from = item ?? { title: '', course: '', type: 'homework', date: today, time: null, done: false, ...defaults };
  $('ed-title').value = from.title;
  $('ed-course').value = from.course ?? '';
  $('ed-type').value = from.type ?? 'homework';
  $('ed-date').value = from.date;
  $('ed-time').value = from.time ?? '';
  $('ed-done').checked = Boolean(from.done);
  $('ed-source').textContent = from.source ? `From the syllabus: "${from.source}"` : '';
  $('ed-delete').hidden = !item;
  $('course-list').replaceChildren(...courseNames().map((name) => h('option', { value: name })));
  editor.showModal();
  if (!item) $('ed-title').focus();
}

$('editor-form').addEventListener('submit', () => {
  const values = {
    title: $('ed-title').value.trim(),
    course: $('ed-course').value.trim(),
    type: $('ed-type').value,
    date: $('ed-date').value,
    time: $('ed-time').value || null,
    done: $('ed-done').checked,
  };
  if (!values.title || !values.date) return;
  values.allDay = !values.time;
  if (editing) {
    if (editing.endDate && editing.endDate < values.date) editing.endDate = null;
    if (!values.time || (editing.endTime && editing.endTime <= values.time)) editing.endTime = null;
    Object.assign(editing, values);
  } else {
    const id = globalThis.crypto?.randomUUID?.() ?? `m${Date.now()}${Math.random().toString(16).slice(2)}`;
    store.items.push({ id, endDate: null, endTime: null, source: '', ...values });
  }
  save();
  renderAll();
});
$('ed-cancel').addEventListener('click', () => editor.close());
$('ed-delete').addEventListener('click', () => {
  store.items = store.items.filter((i) => i !== editing);
  save();
  editor.close();
  renderAll();
});
// Clicking the dimmed backdrop closes the dialog.
editor.addEventListener('click', (e) => { if (e.target === editor) editor.close(); });

// ---------- Assignments ----------

function trackerRow(item) {
  const overdue = !item.done && (item.endDate ?? item.date) < today;
  const check = h('input', { type: 'checkbox', 'aria-label': `Mark ${item.title} as done` });
  check.checked = Boolean(item.done);
  check.addEventListener('click', (e) => e.stopPropagation());
  check.addEventListener('change', () => {
    item.done = check.checked;
    save();
    renderTracker();
  });
  return h('li', { class: `task${item.done ? ' done' : ''}`, tabindex: 0,
    onclick: () => openEditor(item),
    onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openEditor(item); } },
    check,
    h('span', { class: 'task-title' }, item.title),
    item.course ? h('span', { class: 'task-course' }, item.course) : null,
    h('span', { class: `pill ${item.type}` }, TYPE_LABELS[item.type] ?? item.type),
    h('span', { class: 'task-when' }, formatWhen(item)),
    h('span', { class: `task-rel${overdue ? ' overdue' : ''}` }, item.done ? '' : relativeDue(item.date, today)));
}

function renderTracker() {
  const select = $('filter-course');
  const chosen = select.value;
  select.replaceChildren(h('option', { value: '' }, 'All courses'), ...courseNames().map((name) => h('option', { value: name }, name)));
  select.value = courseNames().includes(chosen) ? chosen : '';

  const tasks = store.items.filter((i) => i.type !== 'no-class' && (!select.value || i.course === select.value));
  const p = progress(tasks);
  $('progress').textContent = p.total ? `${p.done} of ${p.total} done` : '';
  $('export').disabled = !store.items.some((i) => !i.done);

  const root = $('tracker');
  if (!tasks.length) {
    root.replaceChildren(h('div', { class: 'empty' },
      h('p', {}, store.items.length ? 'Nothing for this course.' : 'No assignments yet.'),
      h('p', { class: 'muted' }, 'Import a syllabus to fill this in, or add one by hand with New.'),
      h('button', { class: 'ghost', type: 'button', onclick: () => show('import') }, 'Import a syllabus')));
    return;
  }

  const groups = groupByDue(tasks, today);
  const section = (label, list, extra = '') => list.length
    ? h('div', { class: `group ${extra}` },
        h('div', { class: 'group-head' }, label, h('span', { class: 'count' }, list.length)),
        h('ul', { class: 'tasks' }, list.map(trackerRow)))
    : null;
  const done = groups.done.length
    ? h('details', { class: 'group' },
        h('summary', { class: 'group-head' }, 'Done', h('span', { class: 'count' }, groups.done.length)),
        h('ul', { class: 'tasks' }, groups.done.map(trackerRow)))
    : null;
  root.replaceChildren(...[
    section('Overdue', groups.overdue, 'is-overdue'),
    section('Today', groups.today),
    section('Next 7 days', groups.week),
    section('Later', groups.later),
    done,
  ].filter(Boolean));
  if (!groups.overdue.length && !groups.today.length && !groups.week.length && !groups.later.length) {
    root.prepend(h('div', { class: 'empty' }, h('p', {}, 'All caught up.')));
  }
}

$('filter-course').addEventListener('change', renderTracker);
$('new-item').addEventListener('click', () => openEditor(null, { course: $('filter-course').value }));
$('export').addEventListener('click', () => {
  const ics = buildICS(store.items.filter((i) => !i.done), { reminders: true, calendarName: 'Assignments' });
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const link = h('a', { href: url, download: 'assignments.ics' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// ---------- Calendar ----------

function renderCalendar() {
  $('cal-title').textContent = monthFormat.format(new Date(Date.UTC(ui.calYear, ui.calMonth - 1, 1)));
  const weeks = monthGrid(ui.calYear, ui.calMonth);
  const head = weeks[0].map((day) => h('div', { class: 'cal-weekday' }, weekdayFormat.format(utc(day.date))));
  const cells = weeks.flat().map((day) => {
    const chips = itemsOnDay(store.items, day.date).map((item) =>
      h('button', { type: 'button', class: `cal-item pill ${item.type}${item.done ? ' done' : ''}`,
        title: `${item.course ? `${item.course}: ` : ''}${item.title}${item.time ? `, ${formatTime(item.time)}` : ''}`,
        onclick: (e) => { e.stopPropagation(); openEditor(item); } },
        item.title));
    return h('div', { class: `cal-day${day.inMonth ? '' : ' outside'}${day.date === today ? ' today' : ''}`,
      onclick: () => openEditor(null, { date: day.date }) },
      h('span', { class: 'cal-num' }, Number(day.date.slice(8))),
      chips);
  });
  $('calendar').replaceChildren(...head, ...cells);
}

function shiftMonth(delta) {
  const d = new Date(Date.UTC(ui.calYear, ui.calMonth - 1 + delta, 1));
  ui.calYear = d.getUTCFullYear();
  ui.calMonth = d.getUTCMonth() + 1;
  renderCalendar();
}
$('cal-prev').addEventListener('click', () => shiftMonth(-1));
$('cal-next').addEventListener('click', () => shiftMonth(1));
$('cal-today').addEventListener('click', () => {
  ui.calYear = +today.slice(0, 4);
  ui.calMonth = +today.slice(5, 7);
  renderCalendar();
});

// ---------- Grades ----------

function gradeSummary(course) {
  const r = requiredScore(course.components, course.target);
  if (!course.components.length || r.totalWeight === 0) return ['Add the graded parts of the course to see what you need.'];
  const out = [];
  if (r.currentAverage != null) out.push('Average so far: ', h('strong', {}, `${r.currentAverage}%`), '. ');
  if (r.remainingWeight <= 0) {
    out.push('Everything is graded. Final grade: ', h('strong', {}, `${r.minPossible}%`), '.');
  } else if (r.secured) {
    out.push(h('strong', {}, `${course.target}% is already secured`), `, even with zeros on the remaining ${r.remainingWeight}% of the grade.`);
  } else if (!r.achievable) {
    out.push(h('strong', {}, `${course.target}% is out of reach.`), ` The highest possible final grade is ${r.maxPossible}%.`);
  } else {
    out.push('You need an average of ', h('strong', {}, `${r.required}%`), ` on the remaining ${r.remainingWeight}% of the grade to finish with ${course.target}%.`);
  }
  if (Math.abs(r.totalWeight - 100) > 0.01) out.push(` Note: the weights add up to ${r.totalWeight}%, not 100%.`);
  return out;
}

function courseBlock(course) {
  const callout = h('div', { class: 'callout' });
  const refresh = () => { callout.replaceChildren(...gradeSummary(course)); save(); };
  const body = h('tbody');

  const addRow = (c) => {
    const name = h('input', { type: 'text', value: c.name, placeholder: 'Component', 'aria-label': 'Component name' });
    name.addEventListener('input', () => { c.name = name.value; save(); });
    const weight = h('input', { type: 'number', min: 0, max: 100, step: 'any', value: c.weight, 'aria-label': 'Weight in percent' });
    weight.addEventListener('input', () => { c.weight = Number(weight.value) || 0; refresh(); });
    const score = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'not yet', 'aria-label': 'Your score in percent' });
    if (c.score != null) score.value = c.score;
    score.addEventListener('input', () => { c.score = score.value === '' ? null : Number(score.value); refresh(); });
    const row = h('tr', {}, h('td', {}, name), h('td', {}, weight), h('td', {}, score),
      h('td', { class: 'c-x' }, h('button', { class: 'ghost icon', type: 'button', 'aria-label': 'Remove row', onclick: () => {
        course.components = course.components.filter((x) => x !== c);
        row.remove();
        refresh();
      } }, '×')));
    body.append(row);
  };
  course.components.forEach(addRow);

  const title = h('input', { class: 'course-name', type: 'text', value: course.name, placeholder: 'Course name', 'aria-label': 'Course name' });
  title.addEventListener('input', () => { course.name = title.value; save(); });
  const target = h('input', { type: 'number', min: 0, max: 100, step: 'any', value: course.target, 'aria-label': 'Target final grade' });
  target.addEventListener('input', () => { course.target = Number(target.value) || 0; refresh(); });

  callout.replaceChildren(...gradeSummary(course));
  return h('div', { class: 'course' },
    h('div', { class: 'course-head' }, title,
      h('button', { class: 'ghost danger', type: 'button', onclick: () => {
        store.courses = store.courses.filter((c) => c !== course);
        save();
        renderGrades();
      } }, 'Remove')),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Component'), h('th', {}, 'Weight %'), h('th', {}, 'Your score %'), h('th', {}))),
        body)),
    h('div', { class: 'course-foot' },
      h('button', { class: 'ghost', type: 'button', onclick: () => {
        const c = { name: '', weight: 0, score: null };
        course.components.push(c);
        addRow(c);
        refresh();
      } }, '+ Add a row'),
      h('label', {}, 'Target final grade % ', target)),
    callout);
}

function renderGrades() {
  $('grades').replaceChildren(...(store.courses.length
    ? store.courses.map(courseBlock)
    : [h('div', { class: 'empty' }, h('p', {}, 'No courses yet.'), h('p', { class: 'muted' }, 'Importing a syllabus adds its grade breakdown here.'))]));
}
$('add-course').addEventListener('click', () => {
  store.courses.push({ name: '', components: [], target: 90 });
  save();
  renderGrades();
});

// ---------- Import ----------

let pdfjsPromise = null;
function loadPdfjs() {
  pdfjsPromise ??= import(`${PDFJS_BASE}pdf.min.mjs`).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.mjs`;
    return lib;
  });
  return pdfjsPromise;
}

function parseDoc(doc) {
  const season = $('opt-season').value;
  const yearValue = Number($('opt-year').value);
  const year = yearValue >= 2000 && yearValue <= 2100 ? yearValue : null;
  const opts = { dateOrder: $('opt-order').value, course: doc.courseOverride || undefined };
  let parsed = parseSyllabus(doc.lines, opts);
  // A term override needs both parts; fill the missing one from what was detected.
  if (season !== 'auto' || year) {
    const term = {
      season: season !== 'auto' ? season : parsed.term?.season ?? 'spring',
      year: year ?? parsed.term?.year ?? new Date().getFullYear(),
    };
    parsed = parseSyllabus(doc.lines, { ...opts, term });
  }
  doc.course = parsed.course || doc.name.replace(/\.[^.]+$/, '');
  doc.weights = parsed.weights.items;
  doc.events = parsed.events.map((e) => ({ ...e, course: doc.course, include: e.confidence === 'high' && e.type !== 'reading' }));
}

function addDoc(name, lines, courseOverride = '') {
  const doc = { id: ui.nextDocId++, name, lines, courseOverride };
  parseDoc(doc);
  ui.docs.push(doc);
  return doc;
}

async function addFiles(files) {
  const problems = [];
  for (const file of files) {
    try {
      let lines;
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        lines = await extractPdfLines(await loadPdfjs(), await file.arrayBuffer());
        if (!lines.some((l) => l.trim())) {
          problems.push(`${file.name}: no text found. It may be a scanned image; try pasting the text instead.`);
          continue;
        }
      } else {
        lines = (await file.text()).split(/\r?\n/);
      }
      if (!addDoc(file.name, lines).events.length) problems.push(`${file.name}: no dated deadlines found.`);
    } catch (err) {
      console.error(err);
      problems.push(`${file.name}: could not be read.`);
    }
  }
  $('status').textContent = problems.join(' ');
  renderImport();
}

const dropzone = $('dropzone');
$('file-input').addEventListener('change', (e) => {
  addFiles([...e.target.files]);
  e.target.value = '';
});
for (const type of ['dragenter', 'dragover']) {
  dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.add('over'); });
}
for (const type of ['dragleave', 'drop']) {
  dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.remove('over'); });
}
dropzone.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));

$('paste-toggle').addEventListener('click', () => {
  $('paste-panel').hidden = !$('paste-panel').hidden;
  if (!$('paste-panel').hidden) $('paste-text').focus();
});
$('paste-add').addEventListener('click', () => {
  const text = $('paste-text').value;
  if (!text.trim()) return;
  const course = $('paste-course').value.trim();
  const doc = addDoc(course || 'Pasted syllabus', text.split(/\r?\n/), course);
  $('status').textContent = doc.events.length ? '' : 'No dated deadlines found in the pasted text.';
  $('paste-text').value = '';
  $('paste-course').value = '';
  $('paste-panel').hidden = true;
  renderImport();
});
$('sample').addEventListener('click', () => {
  addDoc('sample-syllabus.txt', SAMPLE.split('\n'));
  $('status').textContent = '';
  renderImport();
});
for (const id of ['opt-season', 'opt-year', 'opt-order']) {
  $(id).addEventListener('change', () => {
    // Re-reading with new settings starts from the syllabus again, so edits in the table are reset.
    ui.docs.forEach(parseDoc);
    renderImport();
  });
}

const foundEvents = () =>
  ui.docs.flatMap((d) => d.events).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));

function updateCount() {
  const events = foundEvents();
  const selected = events.filter((e) => e.include).length;
  $('events-count').textContent = `${selected} of ${events.length} selected`;
  $('add-to-tracker').disabled = selected === 0;
}

function reviewRow(e) {
  const row = h('tr', { class: e.include ? '' : 'off' });
  const check = h('input', { type: 'checkbox', 'aria-label': `Include ${e.title}` });
  check.checked = e.include;
  check.addEventListener('change', () => {
    e.include = check.checked;
    row.className = e.include ? '' : 'off';
    updateCount();
  });
  const date = h('input', { type: 'date', value: e.date, 'aria-label': 'Date' });
  date.addEventListener('change', () => {
    if (!date.value) { date.value = e.date; return; }
    e.date = date.value;
    if (e.endDate && e.endDate < e.date) e.endDate = null;
  });
  const time = h('input', { type: 'time', value: e.time ?? '', 'aria-label': 'Time, empty for all day' });
  time.addEventListener('change', () => {
    e.time = time.value || null;
    e.allDay = !e.time;
    if (!e.time || (e.endTime && e.endTime <= e.time)) e.endTime = null;
  });
  const title = h('input', { type: 'text', value: e.title, 'aria-label': 'Title' });
  title.addEventListener('input', () => { e.title = title.value; });

  const until = e.endDate ? ` (through ${e.endDate})` : e.endTime ? ` (until ${formatTime(e.endTime)})` : '';
  row.append(
    h('td', { class: 'c-check' }, check),
    h('td', {}, date),
    h('td', {}, time),
    h('td', { class: 'c-what' }, title,
      h('span', { class: 'source', title: e.source },
        e.confidence === 'low' ? h('span', { class: 'flag' }, 'Date guessed from the row above.') : null,
        `${e.source}${until}`)),
    h('td', {}, h('span', { class: `pill ${e.type}` }, TYPE_LABELS[e.type] ?? e.type)),
    h('td', { class: 'muted' }, e.course));
  return row;
}

function renderImport() {
  $('docs').replaceChildren(...ui.docs.map((doc) =>
    h('li', { class: 'chip' }, doc.name,
      h('button', { type: 'button', 'aria-label': `Remove ${doc.name}`, onclick: () => {
        ui.docs = ui.docs.filter((d) => d !== doc);
        renderImport();
      } }, '×'))));
  const events = foundEvents();
  $('options').hidden = ui.docs.length === 0;
  $('review').hidden = events.length === 0;
  $('events-table').tBodies[0].replaceChildren(...events.map(reviewRow));
  updateCount();
}

$('add-to-tracker').addEventListener('click', () => {
  const incoming = foundEvents()
    .filter((e) => e.include && e.title.trim())
    .map(({ include, confidence, line, ...item }) => ({ ...item, title: item.title.trim(), done: false }));
  const merged = mergeItems(store.items, incoming);
  store.items = merged.items;

  // Carry each syllabus's grade breakdown over to the Grades view.
  for (const doc of ui.docs) {
    if (!doc.weights.length) continue;
    const components = doc.weights.map((w) => ({ name: w.name, weight: w.weight, score: null }));
    const existing = store.courses.find((c) => c.name === doc.course);
    if (!existing) store.courses.push({ name: doc.course, components, target: 90 });
    else if (!existing.components.length) existing.components = components;
  }
  save();

  // Open the calendar on the first month that has something coming up.
  const first = incoming.map((i) => i.date).sort().find((d) => d >= today) ?? incoming.map((i) => i.date).sort()[0];
  if (first) [ui.calYear, ui.calMonth] = [+first.slice(0, 4), +first.slice(5, 7)];

  ui.docs = [];
  $('status').textContent = '';
  show('assignments');
});

// ---------- Start ----------

show(location.hash.slice(1) || (store.items.length ? 'assignments' : 'import'));
