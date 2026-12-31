# Task 3: Data Import and Front-Desk Day Sheet

Khelbaadi Turfs (fictional) — Torodo Full Stack Development Task 3.

## Overview
This project imports the front-desk register into a booking system and provides a day sheet for managing daily bookings.

## Features
- CSV register import and phone number normalisation.
- Duplicate and booking conflict detection.
- Existing website bookings take priority over conflicting register entries.
- Reports invalid dates, times, pitches and missing phone numbers.
- Daily bookings displayed by venue, date and pitch.
- Mark bookings as arrived or no-show.
- Undo desk actions and record payments.
- Customer phone numbers are masked in the day sheet.

## Requirements
- Node.js 22.13 or newer.
- npm.

## Setup
Run `npm install`.

## Run
- `npm start` — start the application.
- `npm run demo` — start the fixed-time demo.
- Open `http://localhost:3000/?venue=VN&date=2026-12-19`.

## Tests
Run `npm test` to execute all tests.

## Full register import
Run `npm run import -- data/register-export.csv --fresh`.

Generated files:
- `output/import-report.csv`
- `output/import-summary.txt`

## Import notes
See [IMPORT-NOTES.md](IMPORT-NOTES.md) for import totals, rows requiring correction, customer follow-ups and conflict decisions.

## Day sheet evidence
- [Website screenshot](docs/day-sheet-VN-2026-12-19.png)
- [PDF day sheet](docs/day-sheet-VN-2026-12-19.pdf)

## Documentation
- [Register import rules](docs/register-import-rules.md)
- [Front-desk rules](docs/desk-rules.md)

## Continuous integration
GitHub Actions runs the test suite, imports the full register into a fresh database, and checks that generated output matches the committed report and summary.
