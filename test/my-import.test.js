import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { importRegister } from '../src/register/importer.js';

const HEADER = 'row_no,entered_at,entered_by,venue,date,time,court,customer,phone,amount,paid,notes';

function makeCsv(...rows) {
  return [HEADER, ...rows].join('\r\n') + '\r\n';
}

function row(no, date, phone = '9826011999', notes = '', time = '6 pm', enteredAt = '2026-12-14T10:00:00+05:30') {
  return `${no},${enteredAt},Desk,${'VN'},${date},${time},Box 1,Test Customer,${phone},,pending,${notes}`;
}

test('3.1 a two-digit year means 20xx', async () => {
  const { parseDate } = await import('../src/register/parse.js');
  assert.equal(parseDate('01/01/27'), '2027-01-01');
});

test('4.3 a 91-prefixed Indian phone is normalised during import', () => {
  const { db } = freshDb();
  const report = importRegister(db, makeCsv(
    row(200, '19/12/2026', '91 98260 11001', '', '4 pm')
  ));

  assert.equal(report[0].outcome, 'IMPORTED');
  const booking = db.prepare('SELECT phone FROM bookings WHERE register_row = 200').get();
  assert.equal(booking.phone, '9826011001');
});

test('4.2 a repeat skips its starting date when it is not a selected weekday', () => {
  const { db } = freshDb();
  const report = importRegister(db, makeCsv(
    row(201, '16/12/2026', '9826011999', 'every Tue & Thu till 24 Dec')
  ));

  assert.deepEqual(
    report.map((item) => item.slotId.slice(6, 16)),
    ['2026-12-17', '2026-12-22', '2026-12-24']
  );
});

test('4.2 a repeat correctly crosses from December into January', () => {
  const { db } = freshDb();
  const report = importRegister(db, makeCsv(
    row(202, '29/12/2026', '9826011999', 'every Tue & Thu till 7 Jan')
  ));

  assert.deepEqual(
    report.map((item) => item.slotId.slice(6, 16)),
    ['2026-12-29', '2026-12-31', '2027-01-05', '2027-01-07']
  );
});

test('4.5 a different customer cannot take a website booking slot', () => {
  const { db } = freshDb();
  const report = importRegister(db, makeCsv(
    row(203, '19/12/2026', '9826011999', '', '7 pm')
  ));

  assert.equal(report[0].outcome, 'CONFLICT_ONLINE');
  assert.equal(report[0].bookingRef, 'KB-N7FFJL');
});

test('4.5 same-phone rows are DUPLICATE and different-phone rows are CONFLICT_REGISTER', () => {
  const { db } = freshDb();
  const enteredAt = '2026-12-14T10:00:00+05:30';

  const report = importRegister(db, makeCsv(
    row(204, '19/12/2026', '9826011999', '', '4 pm', enteredAt),
    row(205, '19/12/2026', '9826011999', '', '4 pm', enteredAt),
    row(206, '19/12/2026', '9826011888', '', '4 pm', enteredAt)
  ));

  assert.deepEqual(report.map((item) => item.outcome), [
    'IMPORTED',
    'DUPLICATE',
    'CONFLICT_REGISTER'
  ]);
});
