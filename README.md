# Due

**Drop in your syllabi. Get every due date.**

[![CI](https://github.com/mtrutschl/due/actions/workflows/ci.yml/badge.svg)](https://github.com/mtrutschl/due/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Due reads your course syllabi and puts every deadline in one place: an assignment tracker, a month calendar, a grade calculator, and a calendar file for Google Calendar, Apple Calendar or Outlook.

It runs entirely in the browser. Syllabi are read on your device, assignments are saved in your browser's local storage, and nothing is uploaded.

**[Try it](https://mtrutschl.github.io/due/)**

![The assignment tracker, grouped by when things are due](docs/assignments.png)

| Review what was found | Month calendar | Grade calculator |
| --- | --- | --- |
| ![Import review table](docs/import.png) | ![Calendar in dark mode](docs/calendar-dark.png) | ![Grades in dark mode](docs/grades-dark.png) |

## What it does

- **Import**: reads syllabus PDFs (or pasted text), finds dated exams, homework, projects, quizzes, labs and days off, and shows them in a review table next to the line each one came from. You fix anything it got wrong before saving.
- **Assignments**: a tracker grouped into Overdue, Today, Next 7 days, Later and Done. Tick things off, filter by course, add your own, click any row to edit it.
- **Calendar**: a month view of everything. Click a day to add an assignment, click an item to edit it.
- **Grades**: picks up the grade breakdown from each syllabus (for example "Homework 25%, Final 30%") and tells you what average you need on the remaining work to reach a target.
- **Export**: downloads an `.ics` file of everything not done yet, with a reminder a day before each item.
- Light and dark mode, following your system setting until you switch it.

## Run it

There is no build step and there are no dependencies.

```sh
git clone https://github.com/mtrutschl/due.git
cd due
npm start          # serves the folder at http://localhost:8000
```

Opening `index.html` directly from disk will not work, because browsers block JavaScript modules on `file://` pages. Any static file server is fine.

To put it online, push the repository to GitHub and turn on GitHub Pages for the main branch (Settings, Pages, "Deploy from a branch"). The site is plain static files.

PDF reading uses [pdf.js](https://mozilla.github.io/pdf.js/), loaded from the jsDelivr CDN the first time you add a PDF. Everything else works offline.

## How the parsing works

The parser is rule-based on purpose: it is fast, private, free to run, and every result can be traced to a line of the syllabus.

1. **Lines** (`src/pdf.js`). pdf.js returns loose text fragments with coordinates. They are grouped back into rows, with wide gaps kept as column breaks.
2. **Dates and times** (`src/dates.js`). Finds forms such as `Friday, September 11`, `Sept. 12, 2026`, `9/25`, `11 October`, `2026-09-25`, ranges such as `Nov 23-27`, and times such as `11:59 pm`, `7:00-9:00 PM` or `noon`. A date with no year takes it from the term stated in the syllabus ("Fall 2026"), or failing that the year that puts it closest to today.
3. **Events** (`src/events.js`). A line becomes an event when it has a date and a word that marks something to act on (exam, homework, due, quiz and so on). Lines with several dates are split so each date gets its own event. In table rows the event is named after the cell that describes it.
4. **Grade weights** (`src/weights.js`). Looks for "name plus percentage" lines under a grading heading and skips letter-grade scales and late penalties.
5. **Calendar file** (`src/ics.js`). A small RFC 5545 writer: escaping, 75-octet line folding, all-day and timed events, reminders.

`src/tracker.js` holds the logic for grouping assignments and laying out the month grid, and `src/grade.js` does the "what do I need" maths. All of `src/` is plain functions with no DOM access, so it is covered by unit tests. `app.js` is the interface.

## Tests

```sh
npm test
```

Uses Node's built-in test runner (Node 20 or later), so there is nothing to install. The fixtures in `tests/fixtures/` are two made-up syllabi, one written as prose and one as a table.

## Known limits

These are the honest gaps, and good first issues:

- **Recurring deadlines** such as "homework is due every Friday at 5 pm" are not expanded into dated events.
- **Scanned PDFs** have no text layer, so nothing is found. Pasting the text works. OCR (for example with tesseract.js) would fix this.
- **Points-based grading** ("Homework: 200 points") is not read as weights, only percentages are.
- **Word documents** are not read directly. Save as PDF or paste the text.
- **Dates carried across lines.** When a table cell wraps onto its own line, the date is taken from the row above and the result is flagged and left unticked for you to confirm. Layouts further from that are missed.
- **Storage is per browser.** There is no account or sync, so assignments saved on a laptop do not appear on a phone. The exported calendar file is the way to move them.
- Syllabi vary enormously. Expect to correct a few rows on real documents, which is why the review step exists.

## Ideas for what to build next

- Collect real syllabi (with permission) into a test set and measure precision and recall, so parser changes can be judged with numbers.
- An optional language-model pass for lines the rules cannot place.
- A JSON export and import, so data can be backed up or moved between devices.
- A week view, and drag to reschedule in the calendar.
- A subscription link that calendars can follow, instead of a one-off file.

## Contributing

The most useful contribution is a syllabus line the parser got wrong. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
