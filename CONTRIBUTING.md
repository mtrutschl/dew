# Contributing

Thanks for helping. Dew has no build step and no dependencies, so getting started takes a minute:

```sh
git clone https://github.com/mtrutschl/dew.git
cd dew
npm test      # Node 20 or later
npm start     # http://localhost:8000
```

## Reporting a line the parser missed

This is the most valuable kind of report. Open an issue with:

- the line (or few lines) of the syllabus, copied as text, with names removed
- what Dew produced
- what it should have produced

Please do not attach whole syllabi unless you have permission to share them.

## Changing the parser

1. Add the failing line to a test in `tests/` first.
2. Make it pass in `src/` (`dates.js` for date and time forms, `events.js` for what counts as an event, `weights.js` for grade breakdowns).
3. Run `npm test` and check that nothing else changed.

Everything in `src/` is plain functions with no access to the page, which keeps it testable. Interface code belongs in `app.js`.

## Style

- Plain JavaScript modules, no frameworks, no build step.
- Text from a syllabus goes into the page as text, never as HTML.
- Nothing may send a user's syllabus or assignments off their device.
