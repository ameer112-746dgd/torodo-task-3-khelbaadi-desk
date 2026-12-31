// Front-desk day sheet. Talks to the API in docs/desk-rules.md.
import { formatHour, formatRupees } from './format.js';

const $ = (id) => document.getElementById(id);

const els = {
  pick: $('pick'),
  venue: $('venue'),
  date: $('date'),
  print: $('print'),
  title: $('title'),
  status: $('status'),
  totals: $('totals'),
  thead: document.querySelector('#sheet thead'),
  tbody: document.querySelector('#sheet tbody'),
  payDialog: $('pay-dialog'),
  payForm: $('pay-form'),
  paySummary: $('pay-summary'),
  payAmount: $('pay-amount'),
  payError: $('pay-error'),
  payCancel: $('pay-cancel'),
};

let paying = null;

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await res.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error('The server returned an invalid response.');
  }

  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`);
  }

  return data;
}

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  }

  for (const child of children) {
    if (child !== null && child !== undefined) node.append(child);
  }

  return node;
};

function renderTotals(t) {
  const items = [
    ['Bookings', t.bookings],
    ['Arrived', t.arrived],
    ['No-show', t.noShow],
    ['Value', formatRupees(t.amountPaise)],
    ['Paid', formatRupees(t.paidPaise)],
    ['Still due', formatRupees(t.duePaise)],
  ];

  els.totals.replaceChildren(
    ...items.map(([label, value]) =>
      el('div', {}, el('span', {}, label), el('strong', {}, String(value)))
    )
  );
}

function bookingCell(b) {
  const booking = el('div', { class: 'booking' });

  booking.append(
    el('span', { class: 'who' }, b.name),
    el('span', {}, `Phone ending ${b.phoneLast4}`),
    el('span', { class: `badge ${b.source}` }, b.source),
    el(
      'div',
      { class: 'money' },
      `Amount: ${formatRupees(b.amountPaise)}`
    ),
    el(
      'div',
      { class: 'money' },
      `Paid: ${formatRupees(b.paidPaise)}`
    ),
    el(
      'div',
      { class: 'money due' },
      `Due: ${formatRupees(b.duePaise)}`
    )
  );

  if (b.checkin === 'arrived') {
    booking.append(el('span', { class: 'checkin arrived' }, 'Arrived'));
  } else if (b.checkin === 'no_show') {
    booking.append(el('span', { class: 'checkin no_show' }, 'No-show'));
  } else {
    booking.append(el('span', { class: 'checkin' }, 'Not checked in'));
  }

  const actions = el('div', { class: 'cell-actions no-print' });

  if (b.checkin === null) {
    actions.append(
      el('button', {
        type: 'button',
        onClick: () => checkin(b, 'arrived'),
      }, 'Arrived'),
      el('button', {
        type: 'button',
        onClick: () => checkin(b, 'no_show'),
      }, 'No-show')
    );
  } else {
    actions.append(
      el('button', {
        type: 'button',
        onClick: () => checkin(b, null),
      }, 'Undo')
    );
  }

  if (b.duePaise > 0) {
    actions.append(
      el('button', {
        type: 'button',
        onClick: () => openPayment(b),
      }, 'Take payment')
    );
  }

  booking.append(actions);
  return booking;
}

function renderSheet(day) {
  els.title.textContent =
    `${day.venue.name} - ${day.weekday} ${els.date.value}`;

  els.status.textContent = day.closed
    ? 'This venue is closed on the selected date.'
    : '';

  renderTotals(day.totals);

  const header = el(
    'tr',
    {},
    el('th', { class: 'time' }, 'Time'),
    ...day.pitches.map((pitch) => el('th', {}, pitch.label))
  );

  els.thead.replaceChildren(header);
  els.tbody.replaceChildren();

  if (day.closed) return;

  for (const row of day.rows) {
    const cells = row.cells.map((booking) => {
      if (!booking) {
        return el('td', { class: 'free' }, 'Free');
      }

      return el('td', {}, bookingCell(booking));
    });

    els.tbody.append(
      el(
        'tr',
        {},
        el(
          'th',
          { class: 'time' },
          `${formatHour(row.start)} – ${formatHour(row.end)}`
        ),
        ...cells
      )
    );
  }
}

async function loadDay() {
  const params = new URLSearchParams({
    venue: els.venue.value,
    date: els.date.value,
  });

  history.replaceState(null, '', `?${params}`);
  els.status.textContent = 'Loading...';

  try {
    const day = await api('GET', `/api/desk/day?${params}`);
    renderSheet(day);
  } catch (err) {
    els.status.textContent = err.message;
    els.thead.replaceChildren();
    els.tbody.replaceChildren();
    els.totals.replaceChildren();
  }
}

async function checkin(booking, status) {
  els.status.textContent = 'Updating check-in...';

  try {
    await api(
      'POST',
      `/api/desk/bookings/${booking.id}/checkin`,
      { status }
    );

    await loadDay();
  } catch (err) {
    els.status.textContent = err.message;
  }
}

function openPayment(booking) {
  paying = booking;
  els.payError.textContent = '';
  els.paySummary.textContent =
    `${booking.name} — outstanding balance: ${formatRupees(booking.duePaise)}`;

  els.payAmount.value = (booking.duePaise / 100).toFixed(2);
  els.payAmount.max = (booking.duePaise / 100).toFixed(2);

  els.payDialog.showModal();
}

els.payForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!paying) return;

  const rupees = Number(els.payAmount.value);
  const amountPaise = Math.round(rupees * 100);
  const method = els.payForm.querySelector(
    'input[name="method"]:checked'
  )?.value;

  if (!Number.isFinite(rupees) || !Number.isSafeInteger(amountPaise) ||
      amountPaise <= 0) {
    els.payError.textContent = 'Enter a valid payment amount.';
    return;
  }

  els.payError.textContent = 'Saving payment...';

  try {
    await api(
      'POST',
      `/api/desk/bookings/${paying.id}/payments`,
      { amountPaise, method }
    );

    els.payDialog.close();
    paying = null;
    await loadDay();
  } catch (err) {
    els.payError.textContent = err.message;
  }
});

els.payCancel.addEventListener('click', () => {
  els.payDialog.close();
  paying = null;
});

els.pick.addEventListener('submit', (event) => {
  event.preventDefault();
  loadDay();
});

els.print.addEventListener('click', () => window.print());

async function initialise() {
  try {
    const { venues } = await api('GET', '/api/venues');

    for (const venue of venues) {
      els.venue.append(
        el('option', { value: venue.id }, venue.name)
      );
    }

    const params = new URLSearchParams(location.search);

    els.venue.value = params.get('venue') || 'VN';
    els.date.value =
      params.get('date') ||
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date());

    await loadDay();
  } catch (err) {
    els.status.textContent = err.message;
  }
}

initialise();
