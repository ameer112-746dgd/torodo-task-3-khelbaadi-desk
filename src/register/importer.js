import { clock } from '../clock.js';
import { parseCsv } from '../csv.js';
import { weekdayOf } from '../ist.js';
import { priceFor } from '../tariff.js';
import { getPitch, makeSlotId, openHoursOf } from '../venues.js';
import {
  isCancelled,
  normalisePhone,
  parseDate,
  parsePaid,
  parsePitch,
  parseRecurrence,
  parseTimeRange,
} from './parse.js';

export const GO_LIVE = '2026-12-15';

export const OUTCOMES = [
  'IMPORTED',
  'DUPLICATE',
  'CONFLICT_ONLINE',
  'CONFLICT_REGISTER',
  'PAST',
  'CLOSED',
  'CANCELLED',
  'BAD_DATE',
  'BAD_TIME',
  'UNKNOWN_PITCH',
  'NEEDS_PHONE',
];

export function refFor(rowNo, slotId) {
  const match = /^(.+)-(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(slotId);
  if (!match) throw new Error(`Invalid slot ID: ${slotId}`);

  return `RG-${String(rowNo).padStart(4, '0')}-${match[2]}${match[3]}${match[4]}-${match[5]}`;
}

export function addDays(date, amount) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function expandDates(start, recurrence) {
  if (!recurrence) return [start];
  if (recurrence.until < start) return [];

  const dates = [];
  for (let date = start; date <= recurrence.until; date = addDays(date, 1)) {
    if (recurrence.days.includes(weekdayOf(date))) dates.push(date);
  }
  return dates;
}

function rowResult(rowNo, outcome) {
  return {
    rowNo,
    slotId: '',
    outcome,
    bookingRef: '',
    note: '',
  };
}

export function importRegister(db, csvText) {
  const rows = parseCsv(csvText);
  if (!rows.length) return [];

  const orderedRows = rows
    .map((row, index) => ({ ...row, _index: index, _rowNo: Number(row.row_no) }))
    .sort((a, b) =>
      String(a.entered_at ?? '').localeCompare(String(b.entered_at ?? '')) ||
      a._rowNo - b._rowNo ||
      a._index - b._index
    );

  const report = [];

  db.exec('BEGIN');

  try {
    const existingBookings = db.prepare(
      "SELECT * FROM bookings WHERE status = 'booked'"
    ).all();

    const liveBySlot = new Map(
      existingBookings.map((booking) => [booking.slot_id, booking])
    );

    const insertBooking = db.prepare(`
      INSERT INTO bookings (
        ref, slot_id, pitch_id, date, hour,
        customer_name, phone, amount_paise, paid_paise,
        source, register_row, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'register', ?, 'booked', ?)
    `);

    for (const row of orderedRows) {
      const rowNo = row._rowNo;

      // Row-level checks: the order is part of the import specification.
      if (isCancelled(row.notes)) {
        report.push(rowResult(rowNo, 'CANCELLED'));
        continue;
      }

      const startDate = parseDate(row.date);
      const recurrence = parseRecurrence(row.notes);

      if (!startDate || recurrence === 'BAD') {
        report.push(rowResult(rowNo, 'BAD_DATE'));
        continue;
      }

      const dates = expandDates(startDate, recurrence);
      if (!dates.length) {
        report.push(rowResult(rowNo, 'BAD_DATE'));
        continue;
      }

      const hours = parseTimeRange(row.time);
      if (!hours || !hours.length) {
        report.push(rowResult(rowNo, 'BAD_TIME'));
        continue;
      }

      const pitchId = parsePitch(row.venue, row.court);
      const pitch = pitchId ? getPitch(pitchId) : null;

      if (!pitch) {
        report.push(rowResult(rowNo, 'UNKNOWN_PITCH'));
        continue;
      }

      const phone = normalisePhone(row.phone);
      if (!phone) {
        report.push(rowResult(rowNo, 'NEEDS_PHONE'));
        continue;
      }

      const customerName = String(row.customer ?? '').trim() || '(no name)';
      const payment = parsePaid(row.paid);
      let advanceRemaining = payment.kind === 'advance' ? payment.paise : 0;

      // Process each date, then each hour, in chronological order.
      for (const date of dates) {
        const openHours = new Set(openHoursOf(pitch.venue, date));

        for (const hour of hours) {
          const slotId = makeSlotId(pitchId, date, hour);
          const ownRef = refFor(rowNo, slotId);

          if (date < GO_LIVE) {
            report.push({
              rowNo, slotId, outcome: 'PAST', bookingRef: '', note: '',
            });
            continue;
          }

          if (!openHours.has(hour)) {
            report.push({
              rowNo, slotId, outcome: 'CLOSED', bookingRef: '', note: '',
            });
            continue;
          }

          const existing = liveBySlot.get(slotId);

          // An earlier run of this same register row is still an import.
          if (
            existing &&
            existing.source === 'register' &&
            Number(existing.register_row) === rowNo &&
            existing.ref === ownRef
          ) {
            report.push({
              rowNo, slotId, outcome: 'IMPORTED', bookingRef: existing.ref, note: '',
            });
            continue;
          }

          if (existing) {
            if (existing.phone === phone) {
              report.push({
                rowNo, slotId, outcome: 'DUPLICATE',
                bookingRef: existing.ref, note: '',
              });
            } else if (existing.source === 'register') {
              report.push({
                rowNo, slotId, outcome: 'CONFLICT_REGISTER',
                bookingRef: existing.ref, note: '',
              });
            } else {
              report.push({
                rowNo, slotId, outcome: 'CONFLICT_ONLINE',
                bookingRef: existing.ref, note: '',
              });
            }
            continue;
          }

          const amountPaise = priceFor(pitchId, date, hour);

          let paidPaise = 0;
          if (!recurrence && payment.kind === 'full') {
            paidPaise = amountPaise;
          } else if (!recurrence && payment.kind === 'advance') {
            paidPaise = Math.min(advanceRemaining, amountPaise);
            advanceRemaining -= paidPaise;
          }

          insertBooking.run(
            ownRef,
            slotId,
            pitchId,
            date,
            hour,
            customerName,
            phone,
            amountPaise,
            paidPaise,
            rowNo,
            clock.now()
          );

          const inserted = {
            ref: ownRef,
            slot_id: slotId,
            pitch_id: pitchId,
            date,
            hour,
            customer_name: customerName,
            phone,
            amount_paise: amountPaise,
            paid_paise: paidPaise,
            source: 'register',
            register_row: rowNo,
            status: 'booked',
          };

          liveBySlot.set(slotId, inserted);

          report.push({
            rowNo, slotId, outcome: 'IMPORTED', bookingRef: ownRef, note: '',
          });
        }
      }
    }

    db.exec('COMMIT');

    // Report order is by row number, while slot order within each row
    // remains date then hour.
    report.sort((a, b) => a.rowNo - b.rowNo);

    return report;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
