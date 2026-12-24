# How it works

The parser is rule-based on purpose: it is fast, private, free to run, and every result can be traced to a line of the syllabus.

1. **Lines** (`src/pdf.js`). pdf.js returns loose text fragments with coordinates. They are grouped back into rows, with wide gaps kept as column breaks.
2. **Dates and times** (`src/dates.js`). Finds forms such as `Friday, September 11`, `Sept. 12, 2026`, `9/25`, `11 October`, `2026-09-25`, ranges such as `Nov 23-27`, and times such as `11:59 pm`, `7:00-9:00 PM` or `noon`. A date with no year takes it from the term stated in the syllabus ("Fall 2026"), or failing that the year that puts it closest to today.
3. **Events** (`src/events.js`). A line becomes an event when it has a date and a word that marks something to act on (exam, homework, due, quiz and so on). Lines with several dates are split so each date gets its own event. In table rows the event is named after the cell that describes it.
4. **Grade weights** (`src/weights.js`). Looks for "name plus percentage" lines under a grading heading and skips letter-grade scales and late penalties.
5. **Calendar file** (`src/ics.js`). A small RFC 5545 writer: escaping, 75-octet line folding, all-day and timed events, reminders.

`src/tracker.js` groups assignments and lays out the month grid, and `src/grade.js` does the "what do I need" maths. Everything in `src/` is plain functions with no access to the page, so it is covered by unit tests. `app.js` is the interface.

PDF reading uses [pdf.js](https://mozilla.github.io/pdf.js/), loaded from the jsDelivr CDN the first time a PDF is added. Everything else works offline. Assignments are saved in the browser's local storage.

## Known limits

- **Recurring deadlines** such as "homework is due every Friday at 5 pm" are not expanded into dated events.
- **Scanned PDFs** have no text layer, so nothing is found. Pasting the text works.
- **Points-based grading** ("Homework: 200 points") is not read as weights, only percentages are.
- **Word documents** are not read directly. Save as PDF or paste the text.
- **Wrapped table cells.** When a cell wraps onto its own line, the date is taken from the row above and the row is flagged and left unticked for you to confirm.
- **No sync.** Data stays in one browser. The exported calendar file is the way to move it.

## Ideas

- A test set of real syllabi (shared with permission) to measure precision and recall.
- An optional language-model pass for lines the rules cannot place.
- JSON export and import for backup.
- A week view, and drag to reschedule.
