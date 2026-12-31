// Register cell parsing — docs/register-import-rules.md section 3.
import { normalisePhone } from '../phone.js';

export { normalisePhone };

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function validDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function resolveYear(value) {
  const year = Number(value);
  return value.length === 2 ? 2000 + year : year;
}

export function parseDate(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const value = raw.trim();

  // ISO date: YYYY-MM-DD
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    return validDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  // Day-first numeric date: D/M/YYYY or D-M-YY
  match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (match) {
    return validDate(resolveYear(match[3]), Number(match[2]), Number(match[1]));
  }

  // Day Month [Year], e.g. 19-Dec-26 or 19 Dec
  match = value.match(/^(\d{1,2})[\s-]+([a-zA-Z]+)(?:[\s,-]+(\d{2}|\d{4}))?$/);
  if (match) {
    const month = MONTHS[match[2].toLowerCase()];
    if (!month) return null;

    const year = match[3]
      ? resolveYear(match[3])
      : month === 12 ? 2026 : month === 1 ? 2027 : null;

    return year === null ? null : validDate(year, month, Number(match[1]));
  }

  // Month Day [Year], e.g. Dec 19 or January 2
  match = value.match(/^([a-zA-Z]+)[\s-]+(\d{1,2})(?:[\s,-]+(\d{2}|\d{4}))?$/);
  if (match) {
    const month = MONTHS[match[1].toLowerCase()];
    if (!month) return null;

    const year = match[3]
      ? resolveYear(match[3])
      : month === 12 ? 2026 : month === 1 ? 2027 : null;

    return year === null ? null : validDate(year, month, Number(match[2]));
  }

  return null;
}

function parseTimePart(raw) {
  const match = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|noon)?$/i);
  if (!match) return null;

  const hour = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  let suffix = match[3]?.toLowerCase() ?? null;

  if (minutes !== 0) return null;
  if (suffix === 'noon') suffix = 'pm';

  if (suffix) {
    if (hour < 1 || hour > 12) return null;
    return {
      hour: hour === 12
        ? (suffix === 'am' ? 0 : 12)
        : hour + (suffix === 'pm' ? 12 : 0),
      suffix,
    };
  }

  if (hour < 0 || hour > 23) return null;
  return { hour, suffix: null };
}

export function parseTimeRange(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const value = raw.trim().replace(/[–—]/g, '-');

  // Split a range, or treat the input as one time.
  const range = value.match(/^(.+?)\s*(?:-|to)\s*(.+)$/i);

  if (!range) {
    const single = parseTimePart(value);
    if (!single) return null;
    return single.hour < 24 ? [single.hour] : null;
  }

  const left = parseTimePart(range[1]);
  const right = parseTimePart(range[2]);
  if (!left || !right) return null;

  let start = left.hour;
  let end = right.hour;

  if (left.suffix && right.suffix) {
    // Both ends already interpreted.
  } else if (!left.suffix && right.suffix) {
    const sameHalf = left.hour === 12
      ? (right.suffix === 'am' ? 0 : 12)
      : left.hour + (right.suffix === 'pm' ? 12 : 0);

    const otherHalf = left.hour === 12
      ? (right.suffix === 'am' ? 12 : 0)
      : left.hour + (right.suffix === 'pm' ? 0 : 12);

    start = sameHalf < (right.suffix === "am" && right.hour === 0 ? 24 : end) ? sameHalf : otherHalf;
  } else if (left.suffix && !right.suffix) {
    end = right.hour === 12
      ? (left.suffix === 'am' ? 0 : 12)
      : right.hour + (left.suffix === 'pm' ? 12 : 0);
  }

  // Midnight as an ending time is represented as 24:00.
  if (right.suffix === 'am' && right.hour === 0) end = 24;

  if (start < 0 || start >= 24 || end > 24 || start >= end) return null;
  if (end - start > 3) return null;

  return Array.from({ length: end - start }, (_, index) => start + index);
}

function compact(value) {
  return String(value ?? '').toLowerCase().replace(/[\s._-]/g, '');
}

export function parsePitch(venueRaw, courtRaw) {
  const venue = compact(venueRaw);
  const court = compact(courtRaw);

  if (venue === 'vn' || venue === 'vijaynagar') {
    if (['box1', 'b1', 'c1', 'cricket1', 'cricketbox1'].includes(court)) return 'VN-C1';
    if (['box2', 'b2', 'c2', 'cricket2', 'cricketbox2'].includes(court)) return 'VN-C2';
    return null;
  }

  if (venue === 'rau') {
    if (['cricket', 'box', 'c1', 'cricketbox', 'boxcricket'].includes(court)) return 'RAU-C1';
    if (['football', 'fb', 'futsal', '5s', '5aside', 'f1'].includes(court)) return 'RAU-F1';
    return null;
  }

  if (venue === 'pl' || venue === 'palasia') {
    if (['', 'rooftop', 'terrace', 'football', 'f1', 'fb'].includes(court)) return 'PL-F1';
    return null;
  }

  return null;
}

export function isCancelled(raw) {
  if (typeof raw !== 'string') return false;
  return /\bcancel\w*\b|\bcxl\b|\bshifted\s+to\b/i.test(raw);
}

const WEEKDAYS = [
  ['sun', 'sunday'],
  ['mon', 'monday'],
  ['tue', 'tuesday'],
  ['wed', 'wednesday'],
  ['thu', 'thursday'],
  ['fri', 'friday'],
  ['sat', 'saturday'],
];

function parseWeekday(token) {
  const value = token.toLowerCase();
  const found = WEEKDAYS.find(([, full]) => full.startsWith(value) && value.length >= 3);
  return found ? found[0].replace(/^./, letter => letter.toUpperCase()) : null;
}

export function parseRecurrence(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  if (!/\b(?:every|weekly)\b/i.test(raw)) return null;

  const match = raw.trim().match(/\b(?:every|weekly)\s+(.+?)\s+\btill\b\s+(.+)$/i);
  if (!match) return 'BAD';

  const dayText = match[1].trim();
  const dateText = match[2].trim();

  const tokens = dayText
    .replace(/\band\b/gi, ' ')
    .split(/[\s,&/]+/)
    .filter(Boolean);

  if (!tokens.length) return 'BAD';

  const days = [];
  for (const token of tokens) {
    const day = parseWeekday(token);
    if (!day) return 'BAD';
    if (!days.includes(day)) days.push(day);
  }

  const until = parseDate(dateText);
  if (!until) return 'BAD';

  return { days, until };
}

export function parsePaid(raw) {
  const value = String(raw ?? '').trim().toLowerCase();

  if (
    !value ||
    /^(?:n|no|pending|not\s+paid|unpaid|-)$/i.test(value)
  ) {
    return { kind: 'none', paise: 0 };
  }

  const amountMatch = value.match(
    /(?:adv(?:ance)?\s*(?:rs\.?|₹)?\s*([\d,]+)|(?:rs\.?|₹)\s*([\d,]+)\s*adv(?:ance)?|([\d,]+)\s*adv(?:ance)?)/i
  );

  if (amountMatch) {
    const amountText = amountMatch.slice(1).find(Boolean);
    const rupees = Number(amountText.replace(/,/g, ''));
    if (Number.isFinite(rupees)) {
      return { kind: 'advance', paise: rupees * 100 };
    }
  }

  if (/^(?:y|yes|paid|full|done)\b/i.test(value)) {
    return { kind: 'full', paise: 0 };
  }

  return { kind: 'none', paise: 0 };

}

