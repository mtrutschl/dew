// Minimal iCalendar (RFC 5545) writer. No dependencies.
// Times are written as "floating" local times, so an 11:59 pm deadline shows
// as 11:59 pm in whatever time zone the student's calendar uses.

const pad = (n) => String(n).padStart(2, '0');
const compactDate = (iso) => iso.replaceAll('-', '');

function escapeText(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold a content line at 75 octets, as the spec requires. */
export function foldLine(line) {
  const encoder = new TextEncoder();
  let out = '';
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) {
      out += `${current}\r\n `;
      current = '';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  return out + current;
}

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function addMinutes(iso, time, minutes) {
  const [y, m, d] = iso.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes));
  return {
    date: `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`,
    time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`,
  };
}

const stamp = (iso, time) => `${compactDate(iso)}T${time.replace(':', '')}00`;

function utcStamp(date) {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

const SITS_AT_START = new Set(['exam', 'quiz', 'lab', 'no-class']);

/**
 * @param {object[]} events as produced by extractEvents
 * @param {{calendarName?:string, reminders?:boolean, now?:Date}} opts
 * @returns {string} the contents of an .ics file
 */
export function buildICS(events, opts = {}) {
  const now = utcStamp(opts.now ?? new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//due//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.calendarName ?? 'Syllabus deadlines')}`,
  ];

  for (const e of events) {
    const summary = e.course && !e.title.startsWith(e.course) ? `${e.course}: ${e.title}` : e.title;
    lines.push('BEGIN:VEVENT', `UID:${e.id ?? compactDate(e.date)}-${compactDate(e.date)}@due`, `DTSTAMP:${now}`);

    if (e.allDay || !e.time) {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`);
      lines.push(`DTEND;VALUE=DATE:${compactDate(addDays(e.endDate ?? e.date, 1))}`);
    } else if (e.endTime) {
      const endDate = e.endTime < e.time ? addDays(e.date, 1) : e.date;
      lines.push(`DTSTART:${stamp(e.date, e.time)}`, `DTEND:${stamp(endDate, e.endTime)}`);
    } else if (SITS_AT_START.has(e.type)) {
      const end = addMinutes(e.date, e.time, 60);
      lines.push(`DTSTART:${stamp(e.date, e.time)}`, `DTEND:${stamp(end.date, end.time)}`);
    } else {
      // A deadline: show the half hour that ends at the due time.
      const [hh, mm] = e.time.split(':').map(Number);
      const start = addMinutes(e.date, e.time, -Math.min(30, hh * 60 + mm));
      lines.push(`DTSTART:${stamp(start.date, start.time)}`, `DTEND:${stamp(e.date, e.time)}`);
    }

    lines.push(`SUMMARY:${escapeText(summary)}`);
    if (e.source) lines.push(`DESCRIPTION:${escapeText(`From the syllabus: "${e.source}"`)}`);
    if (e.type) lines.push(`CATEGORIES:${escapeText(e.type)}`);
    if (opts.reminders) {
      // All-day events start at midnight, so -15h lands at 9 am the day before.
      const trigger = e.allDay || !e.time ? '-PT15H' : '-P1D';
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(summary)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
