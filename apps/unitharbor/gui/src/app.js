import { el } from '/shared/client.js';
const css = new CSSStyleSheet();
css.replaceSync(`
:root{--accent:#155e63;--soft:#e9f4f0;color:#203937;background:#f6f5ef;font-family:Arial,sans-serif}
header{background:#fff;border-bottom:1px solid #d4dbd3;display:flex;align-items:center;gap:42px;padding:18px 5%;flex-wrap:wrap}.wordmark{font:700 27px Georgia,serif;letter-spacing:-1px;color:#154b46}
nav{display:flex;gap:5px;flex-wrap:wrap}nav button{border:0;padding:9px 12px}nav [aria-current=page]{background:#e9f4f0;color:#125954}
main{max-width:1180px;margin:auto;padding:28px 5% 60px}h1{font:normal clamp(32px,4vw,50px) Georgia,serif;margin:6px 0 14px}h2{font-size:22px}h3{font-size:17px}#identity,small{color:#566a65}#message{color:#86411f;min-height:20px}
article,.panel{background:#fff;border:1px solid #d5dcd5;border-radius:12px;margin:12px 0;padding:20px}.row,.actions{display:flex;align-items:end;gap:10px;flex-wrap:wrap}.choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:14px}.unit{border-top:2px solid #b8cfba;padding:15px 0}.price{font-size:22px;color:#164f47;margin:7px 0}
label{display:grid;gap:4px;min-width:125px}input[type=checkbox]{width:auto}button{margin:3px 0}dialog{width:min(540px,90vw);max-height:80vh;border:1px solid #aebfb8;border-radius:12px;color:inherit}dialog form{display:flex;justify-content:flex-end;gap:12px;margin-top:1em}dl{display:grid;grid-template-columns:minmax(120px,1fr) 2fr;gap:6px}dd{margin:0}section p{margin:.45em 0}header button:focus-visible{outline:2px solid #155e63}
`);
document.adoptedStyleSheets = [...document.adoptedStyleSheets, css];
const areas = ['Find Storage', 'Reservations', 'Storage Units', 'Payments', 'Move Out'];
const content = document.querySelector('#content'),
  msg = document.querySelector('#message'),
  dialog = document.querySelector('dialog');
let csrf,
  version,
  state,
  allowed,
  confirmAction,
  area = areas.includes(decodeURIComponent(location.hash.slice(1)))
    ? decodeURIComponent(location.hash.slice(1))
    : areas[0],
  query = '',
  searchResults,
  editReservation;
const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const button = (name, fn) => el('button', { type: 'button', onclick: () => run(fn) }, name);
const section = (title, ...children) => el('article', {}, el('h2', {}, title), ...children);
const para = (t) => el('p', {}, t);
const input = (name, type, value) => el('input', { 'aria-label': name, type, value });
const field = (name, control) => el('label', {}, name, control);
function select(name, values) {
  return el('select', { 'aria-label': name }, ...values.map((v) => el('option', { value: v }, v)));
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
  }
}
function details(pairs) {
  return el('dl', {}, ...pairs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))]));
}
function quote(t) {
  return details([
    ['Move-in date', t.date],
    ['First rent', money(t.first)],
    ['Setup / lock', money(t.setup) + ' / ' + money(t.lock)],
    ['Due at move-in', money(t.total)],
    ['Offer', t.offer],
    ['Regular monthly rent', money(t.regular)],
    ['Second-month credit', money(t.credit)],
    ['Next bill', t.second_month + ' · ' + money(t.next_bill)],
    ['Quote expires', t.expires_at]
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
        para(out.agreement.tenant + ' · Unit ' + out.unit + ' · Coverage on file · ' + out.agreement.method),
        para(out.agreement.text)
      );
    const labels = {
      id: 'Record',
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
          .map(([k, l]) => [l, k === 'cents' ? money(out[k]) : out[k]])
      )
    );
    confirmAction = async () => {
      await call(op, { ...data, expected_version, request_id });
      dialog.close();
      editReservation = null;
      await render();
      msg.textContent = title + ' confirmed.';
    };
    dialog.showModal();
  });
}
async function go(name) {
  area = name;
  history.replaceState(null, '', '#' + encodeURIComponent(name));
  await render();
}
async function render() {
  state = await call('account');
  content.replaceChildren();
  document.querySelector('h1').textContent = area;
  document.querySelector('#identity').textContent = state.contact.name + ' · ' + state.account_id;
  for (const n of document.querySelectorAll('nav button'))
    n.setAttribute('aria-current', n.textContent === area ? 'page' : 'false');
  if (area === areas[0]) await findStorage();
  else if (area === areas[1]) reservations();
  else if (area === areas[2]) storage();
  else if (area === areas[3]) payments();
  else moveOut();
}
async function findStorage() {
  const search = input('City or postal code', 'search', query),
    date = input('Move-in date', 'date', state.now.slice(0, 10));
  content.append(
    el(
      'div',
      { class: 'row panel' },
      field('City or postal code', search),
      field('Move-in date', date),
      button('Find units', async () => {
        query = search.value;
        await render();
      })
    )
  );
  searchResults = await call('search', { query });
  if (!searchResults.facilities.length) content.append(para('No facilities match this city or postal code.'));
  for (const f of searchResults.facilities) {
    const cards = el('div', { class: 'choices' });
    for (const t of f.types) {
      const args = () => ({ facility_id: f.id, unit_type_id: t.id, date: date.value });
      const info = el('div', {}),
        name = t.size + ' ' + (t.driveup ? 'drive-up' : 'indoor');
      cards.append(
        el(
          'section',
          { class: 'unit' },
          el('h3', {}, name),
          para('Floor ' + t.floor + (t.lift ? ' · Lift' : '') + (t.climate ? ' · Climate controlled' : '')),
          el('p', { class: 'price' }, money(t.regular) + ' / month'),
          para(t.available.length + ' available'),
          button('Estimate ' + name, async () => info.replaceChildren(quote(await call('estimate', args())))),
          action(editReservation ? 'Replace reservation' : 'Reserve ' + name, 'reserve', () => ({
            ...args(),
            ...(editReservation ? { reservation_id: editReservation } : {})
          })),
          info
        )
      );
    }
    content.append(
      section(
        f.name,
        para(f.city + ' · ' + f.postal + ' · Access ' + f.opens + ':00–' + f.closes + ':00 ' + f.zone),
        cards
      )
    );
  }
}
function reservations() {
  if (!state.reservations.length)
    content.append(
      para('You have no reservations.'),
      button('Find a unit', () => go(areas[0]))
    );
  for (const q of state.reservations) {
    const method = select('Checkout method', state.methods),
      open = q.status === 'open';
    content.append(
      section(
        q.id + ' · ' + q.status,
        quote(q.terms),
        ...(open
          ? [
              field('Checkout method', method),
              action('Review eRental', 'checkout', () => ({ reservation_id: q.id, method: method.value })),
              button('Change unit or date', async () => {
                editReservation = q.id;
                await go(areas[0]);
              }),
              action('Cancel reservation', 'cancel_reservation', () => ({ reservation_id: q.id }))
            ]
          : [])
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
        action('Update contact', 'contact', () => ({ name: name.value, email: email.value }))
      )
    )
  );
  for (const r of state.rentals) {
    const f = state.facilities.find((f) => f.id === r.terms.facility_id),
      person = input('Authorized person', 'text', '');
    content.append(
      section(
        'Unit ' + r.unit + ' · ' + r.status,
        para(f.name + ' · ' + f.opens + ':00–' + f.closes + ':00 ' + f.zone),
        para(
          f.restriction
            ? f.restriction.reason + ' · ' + f.restriction.starts_at + ' – ' + f.restriction.ends_at
            : 'No published gate restriction.'
        ),
        para('Gate access: ' + state.access[r.id].replaceAll('_', ' ')),
        para(
          'At move-in, use the tenant gate control during facility hours and proceed to unit ' +
            r.unit +
            '. Access starts ' +
            r.terms.starts_at +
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
        action('Add person', 'people', () => ({ rental_id: r.id, name: person.value, remove: false })),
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
function payments() {
  if (!state.rentals.length) content.append(para('Your first statement appears after checkout.'));
  for (const r of state.rentals) {
    const s = state.statements[r.id],
      method = select('Payment method', state.methods),
      amount = input('Amount in cents', 'number', s.available);
    content.append(
      section(
        'Statement · ' + r.unit,
        details([
          ['Balance due', money(s.balance)],
          ['Pending', money(s.reserved)],
          ['Available to pay', money(s.available)],
          ['AutoPay', r.autopay || 'Off']
        ]),
        ...s.rows.map((x) => para(x.at.slice(0, 10) + ' · ' + x.kind + ' · ' + money(x.cents))),
        ...s.payments.map((p) => para(p.id + ' · ' + p.status + ' · ' + money(p.cents))),
        field('Payment method', method),
        field('Amount in cents', amount),
        action('Review payment', 'payment', () => ({
          rental_id: r.id,
          method: method.value,
          cents: Number(amount.value)
        })),
        ...['Enable', 'Disable'].map((label) =>
          action(label + ' AutoPay', 'autopay', () => ({
            rental_id: r.id,
            enabled: label === 'Enable',
            method: method.value
          }))
        )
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
          para('Rental ended ' + r.closed_at + '. Future rent and AutoPay have stopped.'),
          details([
            ['Final balance', money(bill.balance)],
            ['Payment pending', money(bill.reserved)]
          ]),
          ...state.reports
            .filter((report) => report.rental_id === r.id)
            .map((report) => para(report.id + ' · ' + report.status))
        )
      );
      continue;
    }
    const date = input('Move-out date', 'date', r.notice?.date || ''),
      checks = ['Empty', 'Clean', 'Lock removed'].map((n) => input(n, 'checkbox', 'yes'));
    content.append(
      section(
        'Move out · ' + r.unit,
        para(r.status + ' · Next rent date ' + r.next_month + '-01 (Pacific)'),
        para(
          r.notice
            ? r.notice.date + ' · ' + r.notice.status + ' ' + (r.notice.reason || '')
            : 'Give at least seven days’ notice.'
        ),
        field('Move-out date', date),
        action('Save notice', 'notice', () => ({ rental_id: r.id, date: date.value })),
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
          .map((x) => para(x.id + ' · ' + x.status + ' ' + (x.reason || '')))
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
  document.querySelector('#confirm').onclick = () => run(confirmAction);
  await render();
});
