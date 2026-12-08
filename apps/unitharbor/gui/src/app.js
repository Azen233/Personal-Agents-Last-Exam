import { el, date as displayDate } from '/shared/client.js';
const areas = ['Find Storage', 'Reservations', 'Storage Units', 'Payments', 'Move Out'];
const content = document.querySelector('#content'),
  msg = document.querySelector('#message'),
  dialog = document.querySelector('dialog');
let csrf,
  version,
  state,
  allowed,
  confirmAction,
  area = currentArea(),
  editReservation;
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const billingZone = 'America/Los_Angeles';
const day = (value) => displayDate(value, { year: 'numeric', timeZone: 'UTC' });
const instant = (value, timeZone = billingZone) =>
  displayDate(value, {
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone
  });
const monthName = (value) =>
  new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(value + '-01')
  );
const methodName = (value) =>
  ({ 'card-valid': 'Saved card', 'card-declined': 'Declined card' })[value] || 'Off';
const facilityFor = (terms) => state.facilities.find((f) => f.id === terms.facility_id);
const photo = (f) =>
  el('img', {
    src: '/photos/' + f.id + '.jpg',
    alt: 'Illustrative self-storage facility in the ' + f.name + ' listing'
  });
function required(node, message) {
  const value = node.value.trim();
  if (!value || !node.checkValidity()) invalid(node, message);
  return value;
}
function invalid(node, message) {
  const label = node.closest('label');
  label.querySelector('.form-error')?.remove();
  label.append(el('span', { class: 'form-error', role: 'alert' }, message));
  node.setAttribute('aria-invalid', 'true');
  node.focus();
  node.oninput = () => {
    node.removeAttribute('aria-invalid');
    label.querySelector('.form-error')?.remove();
  };
  throw Error(message);
}
const button = (name, fn) => el('button', { type: 'button', onclick: () => run(fn) }, name);
const section = (title, ...children) => el('article', {}, el('h2', {}, title), ...children);
const para = (t) => el('p', {}, t);
const input = (name, type, value) =>
  el('input', {
    'aria-label': name,
    type,
    value,
    maxlength: ['email', 'text'].includes(type) ? 180 : null
  });
const field = (name, control) => el('label', {}, name, control);
function select(name, values) {
  return el(
    'select',
    { 'aria-label': name },
    ...values.map((v) => el('option', { value: v }, methodName(v)))
  );
}
async function request(url, body) {
  const r = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Pale-CSRF': csrf || '' },
          body: JSON.stringify(body)
        }
      : {}
  );
  const out = await r.json();
  if (!r.ok) throw Error(out.error || r.statusText);
  return out;
}
async function call(op, args = {}) {
  const out = await request('/api/call', { name: 'unitharbor.' + op, arguments: args });
  if (!['ok', 'committed'].includes(out.status)) throw Error(out.message || out.status);
  version = out.version;
  return out.details;
}
let busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.setAttribute('aria-busy', 'true');
  try {
    msg.textContent = '';
    await fn();
  } catch (e) {
    msg.textContent = e.message;
  } finally {
    busy = false;
    document.body.setAttribute('aria-busy', 'false');
    if (csrf && allowed && area !== currentArea()) restoreRoute();
  }
}
function details(pairs) {
  return el('dl', {}, ...pairs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))]));
}
function quote(t) {
  return details([
    ['Move-in date', day(t.date)],
    ['First rent', money(t.first)],
    ['Setup / lock', money(t.setup) + ' / ' + money(t.lock)],
    ['Due at move-in', money(t.total)],
    ['Offer', t.offer],
    ['Regular monthly rent', money(t.regular)],
    ['Second-month credit', money(t.credit)],
    ['Next bill', monthName(t.second_month) + ' · ' + money(t.next_bill)],
    ['Quote expires', instant(t.expires_at, facilityFor(t).zone)]
  ]);
}
function action(title, op, args) {
  if (!allowed.includes('unitharbor.' + op)) return null;
  return button(title, async () => {
    const data = args(),
      out = await call('preview_' + op, data),
      expected_version = version,
      request_id = crypto.randomUUID();
    const preview = document.querySelector('#preview');
    preview.replaceChildren();
    document.querySelector('#dialog-title').textContent = title;
    if (out.terms) preview.append(quote(out.terms));
    if (out.agreement)
      preview.append(
        para(
          out.agreement.tenant +
            ' · Unit ' +
            out.unit +
            ' · Coverage on file · ' +
            methodName(out.agreement.method)
        ),
        para(out.agreement.text)
      );
    const labels = {
      status: 'Status',
      method: 'Method',
      date: 'Date',
      name: 'Name',
      email: 'Email',
      people: 'Authorized people',
      result: 'Result',
      cents: 'Amount',
      empty: 'Unit empty',
      clean: 'Unit clean',
      unlocked: 'Lock removed'
    };
    preview.append(
      details(
        Object.entries(labels)
          .filter(([k]) => out[k] != null)
          .map(([k, l]) => [
            l,
            k === 'cents'
              ? money(out[k])
              : k === 'method'
                ? methodName(out[k])
                : k === 'date'
                  ? day(out[k])
                  : out[k]
          ])
      )
    );
    confirmAction = async () => {
      await call(op, { ...data, expected_version, request_id });
      dialog.close();
      editReservation = null;
      await render();
      msg.textContent =
        op === 'payment'
          ? 'Payment submitted. Your balance updates after processing.'
          : title + ' confirmed.';
    };
    dialog.showModal();
  });
}
function currentArea() {
  const route = areas.find((item) => '#' + encodeURIComponent(item) === location.hash);
  return route || areas[0];
}
function restoreRoute() {
  const destination = currentArea();
  if (destination === area) return;
  if (busy) return;
  dialog.close();
  editReservation = null;
  area = destination;
  run(render);
}
async function go(name) {
  area = name;
  if (currentArea() !== name) history.pushState(null, '', '#' + encodeURIComponent(name));
  await render();
}
async function render() {
  state = await call('account');
  content.replaceChildren();
  document.querySelector('h1').textContent = area;
  document.querySelector('#identity').textContent = 'Welcome, ' + state.contact.name;
  for (const n of document.querySelectorAll('nav button'))
    n.setAttribute('aria-current', n.textContent === area ? 'page' : 'false');
  if (area === areas[0]) await findStorage();
  else if (area === areas[1]) reservations();
  else if (area === areas[2]) storage();
  else if (area === areas[3]) payments();
  else moveOut();
}
async function findStorage() {
  const params = new URLSearchParams(location.search);
  const search = input('City or postal code', 'search', params.get('city') || '');
  const date = input('Move-in date', 'date', params.get('date') || state.now.slice(0, 10));
  const results = el('div', { class: 'facilities' });
  const sort = el(
    'select',
    { 'aria-label': 'Sort by' },
    el('option', { value: 'default' }, 'Recommended'),
    el('option', { value: 'low' }, 'Lowest rent first'),
    el('option', { value: 'high' }, 'Highest rent first')
  );
  sort.value = params.get('sort') || 'default';
  const filters = [
    ['climate', 'Climate control'],
    ['driveup', 'Drive-up access'],
    ['floor', 'Ground floor']
  ].map(([key, name]) => {
    const check = input(name, 'checkbox', 'yes');
    check.checked = params.get(key) === 'yes';
    return { key, name, check };
  });
  function remember() {
    const url = new URL(location.href);
    for (const [key, value] of [
      ['city', search.value.trim()],
      ['date', date.value],
      ['sort', sort.value],
      ...filters.map((f) => [f.key, f.check.checked ? 'yes' : ''])
    ]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
  }
  const searchForm = el(
    'form',
    {
      class: 'row panel search',
      onsubmit: (e) => {
        e.preventDefault();
        run(async () => {
          remember();
          await render();
        });
      }
    },
    field('City or postal code', search),
    field('Move-in date', date),
    el('button', { type: 'submit' }, 'Find units')
  );
  date.onchange = remember;
  const { facilities } = await call('search', { query: search.value.trim() });
  const side = el(
    'aside',
    { class: 'filters' },
    el('h2', {}, 'Narrow your search'),
    field('Sort by', sort),
    ...filters.map((f) => field(f.name, f.check)),
    el('hr'),
    el('h3', {}, 'Move-in costs'),
    para('Reserve for free. A rental includes a $24 setup fee and a $15 lock.'),
    button('Clear filters', async () => {
      for (const f of filters) f.check.checked = false;
      sort.value = 'default';
      remember();
      display();
    })
  );
  function display() {
    results.replaceChildren();
    for (const f of facilities) {
      const types = f.types.filter((t) =>
        filters.every(({ key, check }) => !check.checked || (key === 'floor' ? t.floor === 1 : t[key]))
      );
      if (!types.length) continue;
      if (sort.value !== 'default')
        types.sort((a, b) => (a.regular - b.regular) * (sort.value === 'low' ? 1 : -1));
      const location = el(
        'article',
        { class: 'location' },
        el(
          'div',
          { class: 'facility' },
          photo(f),
          el(
            'div',
            {},
            el('h2', {}, f.name),
            para(f.city + ' · ' + f.postal),
            para('Daily access ' + hours(f))
          )
        )
      );
      for (const t of types) {
        const args = () => ({
          facility_id: f.id,
          unit_type_id: t.id,
          date: required(date, 'Choose a move-in date.')
        });
        const info = el('div', { class: 'estimate' }),
          name = t.size + ' ' + (t.driveup ? 'drive-up' : 'indoor');
        const reserve = action(
          editReservation ? 'Replace reservation' : 'Reserve ' + name,
          'reserve',
          () => ({ ...args(), ...(editReservation ? { reservation_id: editReservation } : {}) })
        );
        const choice = el(
          'section',
          { class: 'unit' },
          el(
            'div',
            {},
            el('h3', {}, name),
            para(
              'Floor ' + t.floor + (t.lift ? ' · Lift' : '') + (t.climate ? ' · Climate controlled' : '')
            ),
            el('small', {}, t.available.length + ' available')
          ),
          el(
            'div',
            {},
            el('p', { class: 'price' }, money(t.regular) + ' / month'),
            t.intro ? el('small', {}, 'Half price for the first month') : null
          ),
          t.available.length
            ? button('Estimate ' + name, async () =>
                info.replaceChildren(quote(await call('estimate', args())))
              )
            : para('Currently full'),
          t.available.length ? reserve : null,
          info
        );
        location.append(choice);
      }
      results.append(location);
    }
    if (!results.childElementCount)
      results.append(para('No facilities match this city or postal code and the selected features.'));
  }
  for (const node of [sort, ...filters.map((f) => f.check)])
    node.onchange = () => {
      remember();
      display();
    };
  display();
  content.append(searchForm, el('div', { class: 'results' }, results, side));
}
function hours(f) {
  const clock = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
  return clock(f.opens) + '–' + clock(f.closes) + (f.zone === billingZone ? ' Pacific' : ' Mountain');
}
function summary(items) {
  return el(
    'div',
    { class: 'summary-grid' },
    ...items.map(([label, value]) => el('div', {}, el('small', {}, label), el('strong', {}, value)))
  );
}
function reservations() {
  if (!state.reservations.length)
    content.append(
      para('You have no reservations.'),
      button('Find a unit', () => go(areas[0]))
    );
  for (const q of [...state.reservations].reverse()) {
    const method = select('Checkout method', state.methods),
      open = q.status === 'open';
    const t = q.terms,
      f = facilityFor(t),
      type = f.types.find((item) => item.id === t.unit_type_id);
    const rental = state.rentals.find((r) => r.id === q.rental_id);
    const status =
      {
        open: 'Reserved',
        consumed: 'Converted to rental',
        cancelled: 'Cancelled',
        expired: 'Expired',
        replaced: 'Replaced'
      }[q.status] || 'Previous reservation';
    content.append(
      el(
        'article',
        {},
        el(
          'div',
          { class: 'facility' },
          photo(f),
          el(
            'div',
            {},
            el('span', { class: 'status' }, status),
            el('h2', {}, f.name + ' · ' + type.size + ' ' + (type.driveup ? 'drive-up' : 'indoor')),
            para(f.city + ' · ' + f.postal + (rental ? ' · Unit ' + rental.unit : '')),
            para('Move-in ' + day(t.date))
          )
        ),
        summary([
          ['Monthly rent', money(t.regular)],
          ['Move-in total', money(t.total)],
          [monthName(t.second_month) + ' bill', money(t.next_bill)]
        ]),
        open
          ? para(
              'Complete your rental by ' +
                instant(t.expires_at, f.zone) +
                '. A reservation keeps your rate. Unit assignment happens at checkout.'
            )
          : null,
        el('details', {}, el('summary', {}, 'View original offer and fees'), quote(t)),
        open
          ? el(
              'div',
              { class: 'actions' },
              field('Checkout method', method),
              action('Review eRental', 'checkout', () => ({ reservation_id: q.id, method: method.value })),
              button('Change unit or date', async () => {
                editReservation = q.id;
                await go(areas[0]);
              }),
              action('Cancel reservation', 'cancel_reservation', () => ({ reservation_id: q.id }))
            )
          : null
      )
    );
  }
}
function storage() {
  const name = input('Contact name', 'text', state.contact.name),
    email = input('Contact email', 'email', state.contact.email);
  content.append(
    section(
      'Contact details',
      el(
        'div',
        { class: 'row' },
        field('Contact name', name),
        field('Contact email', email),
        action('Update contact', 'contact', () => ({
          name: required(name, 'Enter your name.'),
          email: required(email, 'Enter a valid email address.')
        }))
      )
    )
  );
  for (const r of state.rentals) {
    const f = state.facilities.find((f) => f.id === r.terms.facility_id),
      person = input('Authorized person', 'text', '');
    content.append(
      section(
        'Unit ' + r.unit + ' · ' + r.status,
        para(f.name + ' · ' + hours(f)),
        para(
          f.restriction
            ? f.restriction.reason +
                ' · ' +
                instant(f.restriction.starts_at, f.zone) +
                ' – ' +
                instant(f.restriction.ends_at, f.zone)
            : 'No published gate restriction.'
        ),
        para('Gate access: ' + state.access[r.id].replaceAll('_', ' ')),
        para(
          'At move-in, use the tenant gate control during facility hours and proceed to unit ' +
            r.unit +
            '. Access starts ' +
            instant(r.terms.starts_at, f.zone) +
            '.'
        ),
        el(
          'details',
          {},
          el('summary', {}, 'Rental agreement'),
          para(r.agreement.tenant + ' · ' + r.agreement.unit),
          para(r.agreement.text),
          quote(r.agreement.terms)
        ),
        para('Authorized people: ' + (r.people.join(', ') || 'None')),
        field('Authorized person', person),
        action('Add person', 'people', () => ({
          rental_id: r.id,
          name: required(person, 'Enter the authorized person’s name.'),
          remove: false
        })),
        ...r.people.map((name) =>
          action('Remove ' + name, 'people', () => ({ rental_id: r.id, name, remove: true }))
        ),
        action('Open gate', 'gate', () => ({ rental_id: r.id })),
        r.status === 'scheduled'
          ? action('Cancel scheduled rental', 'cancel_rental', () => ({ rental_id: r.id }))
          : null
      )
    );
  }
}
function statementMonths(statement) {
  const months = new Map();
  const key = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: billingZone
  });
  for (const row of statement.rows.filter((row) => row.cents > 0)) {
    const month = key.format(new Date(row.at)).slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(row);
  }
  const groups = [];
  for (const month of [...months.keys()].sort().reverse()) {
    const entries = [];
    let charges = 0;
    function line(name, detail, value, kind = '') {
      entries.push(
        el(
          'div',
          { class: 'entry ' + kind },
          el('div', {}, name, el('small', {}, detail)),
          el('strong', {}, money(value))
        )
      );
    }
    for (const charge of months.get(month)) {
      charges += charge.cents;
      line(
        charge.kind === 'move_in' ? 'Move-in rent, setup and lock' : 'Monthly rent',
        instant(charge.at),
        charge.cents
      );
      for (const credit of statement.rows.filter((c) => c.applies_to === charge.id)) {
        charges += credit.cents;
        line(
          credit.kind === 'cancellation_credit' ? 'Cancellation credit' : 'First-month credit',
          instant(credit.at),
          credit.cents
        );
      }
      for (const payment of statement.payments) {
        for (const part of payment.allocations.filter((a) => a.charge_id === charge.id)) {
          const source = payment.id.startsWith('auto:')
            ? 'AutoPay'
            : payment.id.startsWith('paid:')
              ? 'Move-in payment'
              : 'Payment';
          const status = { submitted: 'Pending', failed: 'Failed', posted: 'Posted' }[payment.status];
          const detail = [
            methodName(payment.method),
            instant(payment.decided_at || payment.at),
            payment.reason
          ]
            .filter(Boolean)
            .join(' · ');
          line(
            source + ' · ' + status,
            detail,
            payment.status === 'posted' ? -part.cents : part.cents,
            'payment'
          );
        }
      }
    }
    groups.push(
      el(
        'details',
        { class: 'statement-month', open: groups.length === 0 ? true : null },
        el('summary', {}, el('span', {}, monthName(month)), 'Charges ' + money(charges)),
        ...entries
      )
    );
  }
  return groups;
}
function payments() {
  if (!state.rentals.length) content.append(para('Your first statement appears after checkout.'));
  for (const r of state.rentals) {
    const bill = state.statements[r.id],
      method = select('Payment method', state.methods);
    const amount = input('Amount in dollars', 'number', (bill.available / 100).toFixed(2));
    amount.step = '0.01';
    amount.min = '0.01';
    amount.max = (bill.available / 100).toFixed(2);
    function paymentArgs() {
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount.value) || !amount.checkValidity()) {
        invalid(amount, 'Enter a dollar amount from $0.01 to ' + money(bill.available) + '.');
      }
      return { rental_id: r.id, method: method.value, cents: Math.round(Number(amount.value) * 100) };
    }
    const ended = ['closed', 'cancelled'].includes(r.status);
    const autoLabel = r.autopay ? 'Disable AutoPay' : 'Enable AutoPay';
    content.append(
      section(
        facilityFor(r.terms).name + ' · Unit ' + r.unit,
        summary([
          ['Balance due', money(bill.balance)],
          ['Payment pending', money(bill.reserved)],
          ['Available to pay', money(bill.available)],
          ['AutoPay', methodName(r.autopay)]
        ]),
        el(
          'div',
          { class: 'actions' },
          bill.available || !ended ? field('Payment method', method) : null,
          bill.available ? field('Amount in dollars', amount) : null,
          bill.available ? action('Review payment', 'payment', paymentArgs) : null,
          ended
            ? null
            : action(autoLabel, 'autopay', () => ({
                rental_id: r.id,
                enabled: !r.autopay,
                method: method.value
              }))
        ),
        el('h3', {}, 'Monthly statements'),
        ...statementMonths(bill)
      )
    );
  }
}
function moveOut() {
  if (!state.rentals.length) content.append(para('You have no rental to move out of.'));
  for (const r of state.rentals) {
    if (['closed', 'cancelled'].includes(r.status)) {
      const bill = state.statements[r.id];
      content.append(
        section(
          'Unit ' + r.unit + ' · ' + r.status,
          para(
            'Rental ended ' +
              instant(r.closed_at, facilityFor(r.terms).zone) +
              '. Future rent and AutoPay have stopped.'
          ),
          details([
            ['Final balance', money(bill.balance)],
            ['Payment pending', money(bill.reserved)]
          ]),
          ...state.reports
            .filter((report) => report.rental_id === r.id)
            .map((report) => para('Completion report · ' + report.status))
        )
      );
      continue;
    }
    const date = input('Move-out date', 'date', r.notice?.date || ''),
      checks = ['Empty', 'Clean', 'Lock removed'].map((n) => input(n, 'checkbox', 'yes'));
    content.append(
      section(
        'Move out · ' + r.unit,
        para(r.status + ' · Next rent date ' + day(r.next_month + '-01') + ' (Pacific)'),
        para(
          r.notice
            ? day(r.notice.date) + ' · ' + r.notice.status + ' ' + (r.notice.reason || '')
            : 'Give at least seven days’ notice.'
        ),
        field('Move-out date', date),
        action('Save notice', 'notice', () => ({
          rental_id: r.id,
          date: required(date, 'Choose a move-out date.')
        })),
        action('Cancel notice', 'cancel_notice', () => ({ rental_id: r.id })),
        ...checks.map((c, i) => field(['Empty', 'Clean', 'Lock removed'][i], c)),
        action('Report completion', 'report', () => ({
          rental_id: r.id,
          empty: checks[0].checked,
          clean: checks[1].checked,
          unlocked: checks[2].checked
        })),
        ...state.reports
          .filter((x) => x.rental_id === r.id)
          .map((x) => para('Completion report · ' + x.status + ' ' + (x.reason || '')))
      )
    );
  }
}
run(async () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('access');
  if (token) history.replaceState(null, '', location.pathname);
  csrf = (await request('/session', token ? { token } : undefined)).csrf;
  allowed = (await request('/api/tools')).tools.map((t) => t.name);
  document
    .querySelector('nav')
    .append(...areas.map((n) => button(n, () => go(n))), button('Refresh', render));
  window.addEventListener('popstate', restoreRoute);
  window.addEventListener('hashchange', restoreRoute);
  document.querySelector('#confirm').onclick = () => run(confirmAction);
  await render();
});
