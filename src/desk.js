import { ApiError } from './http.js';
import { istMs, istParts, isValidDate, weekdayOf } from './ist.js';
import { getVenue, openHoursOf } from './venues.js';

const invalid = () => new ApiError(400, 'INVALID_INPUT', 'Invalid request.');
const missingBooking = () => new ApiError(404, 'NO_SUCH_BOOKING', 'Booking not found.');
const cancelled = () => new ApiError(409, 'CANCELLED', 'This booking has been cancelled.');

const timeText = (hour) => `${String(hour).padStart(2, '0')}:00`;

/** Rule D2: what the desk may see about one booking. */
export function bookingView(row) {
  return {
    id: row.id,
    ref: row.ref,
    slotId: row.slot_id,
    start: timeText(row.hour),
    name: row.customer_name,
    phoneLast4: row.phone.slice(-4),
    source: row.source,
    amountPaise: row.amount_paise,
    paidPaise: row.paid_paise,
    duePaise: row.amount_paise - row.paid_paise,
    checkin: row.checkin ?? null,
  };
}

/** Rules D1 and D3: build the day sheet for one venue and date. */
export function daySheet(db, venueId, date) {
  const venue = getVenue(venueId);
  if (!venue) {
    throw new ApiError(404, 'NO_SUCH_VENUE', 'Venue not found.');
  }
  if (!isValidDate(date)) throw invalid();

  const hours = openHoursOf(venue, date);
  const pitches = venue.pitches;
  const bookings = db.prepare(
    "SELECT * FROM bookings WHERE date = ? AND status = 'booked'"
  ).all(date);

  const bookingBySlot = new Map(
    bookings.map((booking) => [booking.slot_id, booking])
  );

  const rows = hours.map((hour) => ({
    start: timeText(hour),
    end: hour === 23 ? '24:00' : timeText(hour + 1),
    cells: pitches.map((pitch) => {
      const slotId = `${pitch.id}-${date}-${String(hour).padStart(2, '0')}`;
      const booking = bookingBySlot.get(slotId);
      return booking ? bookingView(booking) : null;
    }),
  }));

  const shown = rows.flatMap((row) => row.cells.filter(Boolean));

  const totals = {
    bookings: shown.length,
    arrived: shown.filter((b) => b.checkin === 'arrived').length,
    noShow: shown.filter((b) => b.checkin === 'no_show').length,
    amountPaise: shown.reduce((sum, b) => sum + b.amountPaise, 0),
    paidPaise: shown.reduce((sum, b) => sum + b.paidPaise, 0),
    duePaise: shown.reduce((sum, b) => sum + b.duePaise, 0),
  };

  return {
    venue,
    weekday: weekdayOf(date),
    closed: hours.length === 0,
    pitches,
    rows,
    totals,
  };
}

/** Rule D4: mark a booking arrived, no-show, or undo its check-in. */
export function setCheckin(db, id, body, now) {
  const status = body?.status;

  if (status !== 'arrived' && status !== 'no_show' && status !== null) {
    throw invalid();
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!booking) throw missingBooking();
  if (booking.status !== 'booked') throw cancelled();

  const today = istParts(now).date;
  if (today > booking.date) {
    throw new ApiError(422, 'DAY_CLOSED', 'This booking day has ended.');
  }

  if (status === 'arrived') {
    const earliest = istMs(booking.date, booking.hour) - 30 * 60 * 1000;
    if (now < earliest) {
      throw new ApiError(422, 'TOO_EARLY', 'It is too early to mark this player arrived.');
    }
  }

  if (status === 'no_show') {
    const earliest = istMs(booking.date, booking.hour) + 15 * 60 * 1000;
    if (now < earliest) {
      throw new ApiError(422, 'TOO_EARLY', 'It is too early to mark this player as a no-show.');
    }
  }

  db.prepare(
    'UPDATE bookings SET checkin = ?, checkin_at = ? WHERE id = ?'
  ).run(status, status === null ? null : now, id);

  return bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
}

/** Rule D5: record a cash or UPI payment at the desk. */
export function addPayment(db, id, body, now) {
  const amountPaise = body?.amountPaise;
  const method = body?.method;

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 ||
      (method !== 'cash' && method !== 'upi')) {
    throw invalid();
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!booking) throw missingBooking();
  if (booking.status !== 'booked') throw cancelled();

  if (booking.paid_paise + amountPaise > booking.amount_paise) {
    throw new ApiError(422, 'OVERPAY', 'Payment exceeds the amount due.');
  }

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO desk_payments (booking_id, amount_paise, method, created_at)
      VALUES (?, ?, ?, ?)
    `).run(id, amountPaise, method, now);

    db.prepare(`
      UPDATE bookings
      SET paid_paise = paid_paise + ?
      WHERE id = ?
    `).run(amountPaise, id);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
}
