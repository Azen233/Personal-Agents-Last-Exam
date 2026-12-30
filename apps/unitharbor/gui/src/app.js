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
    src: '/photos/' + f.photo,
    alt: 'Illustrative self-storage facility in the ' + f.name + ' listing'
  });
const statusWord = (value) =>
  ({
    open: 'Reserved',
    scheduled: 'Scheduled',
    active: 'Active',
    closed: 'Closed',
    cancelled: 'Cancelled',
    submitted: 'Pending review',
    completed: 'Completed',
    outside_access_hours: 'Outside access hours',
    access_restricted: 'Restricted',
    rental_not_active: 'Rental inactive',
    available: 'Available',
    rejected: 'Rejected',
    pending: 'Pending',
    acknowledged: 'Acknowledged',
    approved: 'Approved'
  })[value] ||
  String(value)
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());
function rentalCard(r) {
  const f = facilityFor(r.terms);
  return el(
    'div',
    { class: 'rental-card' },
    el(
      'div',
      { class: 'facility' },
      photo(f),
      el(
        'div',
        {},
        el('span', { class: 'status' }, statusWord(r.status)),
        el('h3', {}, f.name),
        para(f.street + ' · ' + f.city),
        para(hours(f))
      )
    ),
    summary([
      ['Monthly base', money(r.terms.regular)],
      ['Balance', money(state.statements[r.id].balance)],
      ['Move-in', day(r.terms.date)]
    ])
  );
}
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
          .filter(([k]) => out[k] != null && (k !== 'people' || out[k].length))
          .map(([k, l]) => [
            l,
            k === 'status'
              ? statusWord(out[k])
              : k === 'cents'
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
  if (/^#facility-\d+$/.test(location.hash)) return location.hash.slice(1);
  if (['#Locations', '#Size%20guide', '#California'].includes(location.hash))
    return decodeURIComponent(location.hash.slice(1));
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
  document.querySelector('.account').open = false;
  const contact = document.querySelector('#contact');
  const site = state.facilities.find(f => f.id === area) || state.facilities[0];
  contact.textContent = site.city + ' · ' + site.phone;
  document.querySelector('h1').textContent = area.startsWith('facility-') ? 'Facility details' : area;
  document.querySelector('h1').hidden = area === areas[0];
  document.querySelector('#identity').textContent = state.contact.name;
  for (const n of document.querySelectorAll('nav button'))
    n.setAttribute('aria-current', n.textContent === area ? 'page' : 'false');
  if (area === 'Locations' || area === 'California') directory();
  else if (area === 'Size guide') guide();
  else if (area === areas[0] || area.startsWith('facility-')) await findStorage();
  else if (area === areas[1]) reservations();
  else if (area === areas[2]) storage();
  else if (area === areas[3]) payments();
  else moveOut();
}
const link = (caption, page) => el('a', { href: '#' + encodeURIComponent(page) }, caption);
const rent = cents => '$' + (cents / 100).toLocaleString('en-US') + '/mo';
const dimension = size => size.split('x').join("' × ") + "'";
const places = {
  Sacramento: ['sacramento', -13527396, 4654912, 16400],
  'San Francisco': ['san-francisco', -13627928, 4541706, 4200]
};
function miles(f, origin) {
  const rad = Math.PI / 180;
  const a = Math.sin((f.latitude - origin.latitude) * rad / 2) ** 2 +
    Math.cos(origin.latitude * rad) * Math.cos(f.latitude * rad) *
    Math.sin((f.longitude - origin.longitude) * rad / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(a));
}
function mapPanel(rows) {
  const panel = el('div', { class: 'maps' });
  for (const city of new Set(rows.map(f => f.city))) {
    const [file, west, south, span] = places[city];
    const map = el('div', { class: 'map' }, el('img', { src: '/' + file + '.png', alt: city + ' road map' }));
    for (const f of rows.filter(f => f.city === city)) {
      const pin = link(String(state.facilities.indexOf(f) + 1), f.id);
      pin.title = f.street;
      pin.setAttribute('aria-label', 'Open ' + f.street);
      const rad = Math.PI / 180;
      pin.style.left = ((6378137 * f.longitude * rad - west) / span * 100) + '%';
      pin.style.bottom = ((6378137 * Math.asinh(Math.tan(f.latitude * rad)) - south) / span * 100) + '%';
      map.append(pin);
    }
    panel.append(el('strong', {}, city), map);
  }
  if (rows.length) panel.append(el('small', {}, 'Approximate locations · U.S. Census Bureau, TIGERweb'));
  return panel;
}
function directory() {
  content.append(link('Home', areas[0]), ' / United States / ', link('California', 'California'));
  for (const city of Object.keys(places)) {
    const sites = state.facilities.filter(f => f.city === city);
    content.append(section(city + ', CA', el('a', { href: '/?city=' + encodeURIComponent(city) },
      'Find storage in ' + city), ...sites.map(f => el('p', {}, link(f.street, f.id), ' · ' + f.phone))));
  }
}
function guide() {
  content.append(link('Find Storage', areas[0]), para('Select a size to see matching offers. Check door clearance before moving large items.'));
  for (const [band, caption] of [['Small','Boxes, seasonal gear or a compact studio'],
    ['Medium','Furniture from a one-bedroom apartment'], ['Large','Household furniture or business inventory']]) {
    const sizes = new Set(state.facilities.flatMap(f => f.types.filter(t => t.band === band).map(t => t.size)));
    content.append(section(band, para(caption), el('div', { class: 'row' }, ...[...sizes].map(size => {
      const [w, d] = size.split('x').map(Number);
      return el('a', { href: '/?size=' + size }, dimension(size) + ' · ' + w * d + ' sq ft');
    }))));
  }
}
async function findStorage() {
  const detail = area.startsWith('facility-');
  const params = new URLSearchParams(location.search);
  const search = input('Address, city or ZIP', 'search', params.get('city') || '');
  search.placeholder = 'Street, city or ZIP code';
  const results = el('div', { class: 'facilities' });
  const filters = [
    ['climate', 'Climate control'],
    ['driveup', 'Drive-up access'],
    ['ground', 'Ground floor'],
    ['lift', 'Elevator access'],
    ['Small', 'Small'],
    ['Medium', 'Medium'],
    ['Large', 'Large']
  ].map(([key, name]) => {
    const check = input(name, 'checkbox', 'yes');
    check.checked = params.has(key);
    return { key, name, check };
  });
  const sorts = [
    ['default', 'Distance'],
    ['low', 'Lowest price'],
    ['rating', 'Highest rating']
  ].map(([key, name]) => {
    const radio = input(name, 'radio', key);
    radio.name = 'order';
    radio.checked = (params.get('sort') || 'default') === key;
    return { key, name, radio };
  });
  function remember() {
    const url = new URL(location.href);
    for (const [key, node] of Object.entries({ size, kind, use })) {
      if (node.value) url.searchParams.set(key, node.value);
      else url.searchParams.delete(key);
    }
    url.searchParams.set('city', search.value.trim());
    url.searchParams.set('sort', sorts.find((s) => s.radio.checked).key);
    for (const { key, check } of filters)
      if (check.checked) url.searchParams.set(key, 'yes');
      else url.searchParams.delete(key);
    history.replaceState(null, '', url);
  }
  const form = el(
    'form',
    {
      class: 'search-hero',
      onsubmit: (e) => {
        e.preventDefault();
        run(async () => {
          remember();
          await render();
        });
      }
    },
    el(
      'div',
      {},
      el('h1', {}, 'Find Storage Near You'),
      el('div', { class: 'search-bar' }, search, el('button', { type: 'submit' }, 'Find units'))
    ),
    el(
      'ul',
      {},
      el('li', {}, 'Month-to-month rentals'),
      el('li', {}, 'Free, no-obligation holds'),
      el('li', {}, 'No card needed to reserve')
    )
  );
  const found = await call('search', { query: detail ? '' : search.value.trim() });
  const facilities = state.facilities.filter(f => detail ? f.id === area : found.facilities.some(g => g.id === f.id));
  if (detail && !facilities.length) {
    content.append(para('Facility not found.'), link('Find Storage', areas[0]));
    return;
  }
  const origin = facilities[0];
  if (origin) document.querySelector('#contact').textContent = origin.city + ' · ' + origin.phone;
  const choice = (key, label, options) => {
    const node = el('select', { 'aria-label': label }, ...options.map(([value, text]) =>
      el('option', { value }, text)));
    if (!detail && options.some(([v]) => v === params.get(key))) node.value = params.get(key);
    return node;
  };
  const size = choice('size', 'Dimensions', [['', 'All dimensions'],
    ...[...new Set(state.facilities.flatMap(f => f.types.map(t => t.size)))].map(s => [s, dimension(s)])]);
  const kind = choice('kind', 'Storage or parking', [['', 'All units'], ['storage','Storage units'],
    ['vehicle','Vehicle parking'], ['boat','Boat parking'], ['rv','RV parking']]);
  const use = choice('use', 'Storage type', [['', 'All types'], ['business','Business storage'],
    ['always','24-hour access']]);
  const count = el('p', { class: 'count', role: 'status' });
  const explanation = el('small', {});
  const map = el('div', {});
  if (detail) for (const f of filters) f.check.checked = false;
  const side = el(
    'aside',
    { class: 'filters' },
    count, map,
    el('h2', {}, 'Sort by'),
    ...sorts.map((s) => field(s.name, s.radio)),
    el('hr'),
    field('Unit type', kind), field('Storage type', use), explanation,
    el('h2', {}, 'Unit features'),
    ...filters.slice(0, 4).map((f) => field(f.name, f.check)),
    el('hr'),
    el('h2', {}, 'Unit sizes'), field('Dimensions', size),
    ...filters.slice(4).map((f) => field(f.name, f.check)),
    el(
      'details',
      {},
      el('summary', {}, 'Size guide'),
      para('Small · under 75 sq ft'),
      para('Medium · 75–149 sq ft'),
      para('Large · 150 sq ft or more')
    ),
    button('Clear filters', async () => {
      for (const f of filters) f.check.checked = false;
      kind.value = use.value = size.value = '';
      sorts[0].radio.checked = true;
      remember();
      display();
    })
  );
  function display() {
    results.replaceChildren();
    const order = sorts.find((s) => s.radio.checked).key;
    const bands = filters
      .slice(4)
      .filter((f) => f.check.checked)
      .map((f) => f.key);
    const matches = facilities
      .map((f) => ({
        f,
        types: f.types.filter(
          (t) =>
            (!kind.value || (kind.value === 'storage' ? !t.vehicle : t[kind.value])) &&
            (!size.value || size.value === t.size) &&
            (use.value !== 'business' || (!t.vehicle && (t.driveup || t.climate))) &&
            (use.value !== 'always' || (f.opens === 0 && f.closes === 24)) &&
            (!bands.length || bands.includes(t.band)) &&
            filters
              .slice(0, 4)
              .every(({ key, check }) => !check.checked || (key === 'ground' ? t.floor === 1 : t[key]))
        )
      }))
      .filter((g) => g.types.length);
    if (order === 'low') {
      for (const g of matches) g.types.sort((a, b) => a.online - b.online);
      matches.sort((a, b) => a.types[0].online - b.types[0].online);
    }
    if (order === 'rating') matches.sort((a, b) => b.f.rating - a.f.rating);
    if (order === 'default') matches.sort((a, b) => miles(a.f, origin) - miles(b.f, origin));
    count.textContent = matches.length + ' locations · ' + matches.reduce((n, g) => n + g.types.length, 0) + ' offers';
    explanation.textContent = use.value === 'business' ? 'Suggested for inventory based on climate control or drive-up access. No business certification implied.'
      : use.value === 'always' ? 'No 24-hour access is published for these locations. Daily access ends at 10 PM.' : '';
    map.replaceChildren(mapPanel(matches.map(m => m.f)));
    for (const { f, types } of matches) {
      const card = el(
        'article',
        { class: 'location' },
        el(
          'div',
          { class: 'facility' },
          el('div', {}, photo(f), el('small', {}, 'Illustrative interior · site photo unavailable')),
          el(
            'div',
            {},
            el('h2', {}, (state.facilities.indexOf(f) + 1) + '. ', link(f.street, f.id)),
            el('small', {}, f.name + ' · ' + f.phone),
            para(f.street + ', ' + f.city + ' ' + f.postal),
            el('strong', { class: 'stars' }, '★★★★★ ' + f.rating.toFixed(1) + ' · ' + f.reviews + ' reviews'),
            para('Daily access ' + hours(f)),
            detail ? null : el('small', {}, miles(f, origin).toFixed(2) + ' miles from ' + origin.street)
          )
        )
      );
      if (detail) card.append(
        el('details', {}, el('summary', {}, 'Directions and contact'),
          para(f.street + ', ' + f.city + ', CA ' + f.postal + ' · ' + f.phone),
          para('Map point ' + f.latitude + ', ' + f.longitude + '. Enter the address in your navigation app for turn-by-turn directions.')),
        el('details', {}, el('summary', {}, 'Customer reviews (' + f.reviews + ')'),
          para(f.rating + ' out of 5. Individual review text is unavailable for republication.')));
      for (const t of detail ? types : types.slice(0, 3)) {
        const name = t.band + ' ' + dimension(t.size);
        const box = el('div', { class: 'hold-form' });
        const hold = button('Hold now (no obligation)', async () => {
          const date = input('Move-in date', 'date', params.get('date') || '');
          const next = action(
            editReservation ? 'Replace reservation' : 'Review reservation',
            'reserve',
            () => {
              const selected = required(date, 'Choose a move-in date.');
              const url = new URL(location.href);
              url.searchParams.set('date', selected);
              history.replaceState(null, '', url);
              return {
                facility_id: f.id,
                unit_type_id: t.id,
                date: selected,
                ...(editReservation ? { reservation_id: editReservation } : {})
              };
            }
          );
          for (const old of results.querySelectorAll('.hold-form')) old.replaceChildren();
          box.replaceChildren(field('Move-in date', date), next);
          date.focus();
        });
        const features = [
          t.vehicle ? (t.rv ? 'RV, boat or vehicle' : 'Boat or vehicle') : null,
          t.lift ? '↑ Elevator' : null,
          t.floor === 1 ? 'Ground floor' : null,
          t.climate ? '❄ Climate controlled' : null,
          t.driveup ? 'Drive-up access' : null,
          t.door + ' door',
          t.near ? 'Near entrance or lift' : null,
          t.enclosed ? 'Enclosed' : null
        ].filter(Boolean);
        card.append(
          el(
            'section',
            { class: 'unit' },
            el(
              'div',
              {},
              el('small', {}, t.band + ' · ' + (t.driveup ? 'Outdoor' : 'Indoor')),
              el('h3', {}, name),
              link('Size guide', 'Size guide'), para(features.join(' · '))
            ),
            el(
              'div',
              { class: 'rent' },
              el('small', {}, 'WEB ONLY OFFER'),
              el('b', {}, 'Months 1–' + t.months + ' · ' + t.discount + '% OFF'),
              el('strong', {}, el('s', {}, rent(t.regular)), ' ', rent(t.online)),
              el('span', {}, 'Months 5–12 · In-store rent ' + rent(t.regular))
            ),
            el(
              'div',
              { class: 'hold' },

              t.free_lock ? el('small', {}, 'Free lock') : null,
              t.available.length
                ? allowed.includes('unitharbor.reserve')
                  ? hold
                  : para('Available')
                : para('Currently full')
            ),
            box
          )
        );
      }
      if (!detail) card.append(link('View all ' + f.types.length + ' units at this facility', f.id));
      results.append(card);
    }
    if (!matches.length) results.append(para('No facilities match this address or the selected features.'));
  }
  for (const node of [size, kind, use, ...sorts.map((s) => s.radio), ...filters.map((f) => f.check)])
    node.onchange = () => {
      remember();
      display();
    };
  display();
  content.append(
    detail ? link('Back to results', areas[0]) : form,
    el('p', { class: 'crumb' }, link('Home', areas[0]), ' / ', link('Locations', 'Locations'),
      ' / United States / ', link('California', 'California'), ' / ', detail ? origin.city : search.value || 'All locations',
      ' · ', link('View the size guide', 'Size guide')),
    el('h2', { class: 'city-title' }, detail ? origin.street : 'Self storage units near you in ' +
      (search.value ? (origin?.city || search.value) + ', CA' : 'California')),
    el(
      'p',
      { class: 'fee-note' },
      'One-time $29 administration fee at move-in. Locks are $15 unless included in the offer.'
    ),
    el('div', { class: 'results' }, results, side)
  );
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
          el('div', {}, photo(f), el('small', {}, 'Illustrative interior · site photo unavailable')),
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
          ['Online monthly rent', money(t.first)],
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
        'Unit ' + r.unit + ' · ' + statusWord(r.status),
        rentalCard(r),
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
        para('Gate access: ' + statusWord(state.access[r.id])),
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
          'Unit ' + r.unit + ' · ' + statusWord(r.status),
          rentalCard(r),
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
            .map((report) => para('Completion report · ' + statusWord(report.status)))
        )
      );
      continue;
    }
    const date = input('Move-out date', 'date', r.notice?.date || ''),
      checks = ['Empty', 'Clean', 'Lock removed'].map((n) => input(n, 'checkbox', 'yes'));
    content.append(
      section(
        'Move out · ' + r.unit,
        rentalCard(r),
        para('Next rent date ' + day(r.next_month + '-01') + ' (Pacific)'),
        para(
          r.notice
            ? day(r.notice.date) + ' · ' + statusWord(r.notice.status) + ' ' + (r.notice.reason || '')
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
          .map((x) => para('Completion report · ' + statusWord(x.status) + ' ' + (x.reason || '')))
      )
    );
  }
}
run(async () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('access');
  if (token) history.replaceState(null, '', location.pathname);
  csrf = (await request('/session', token ? { token } : undefined)).csrf;
  allowed = (await request('/api/tools')).tools.map((t) => t.name);
  document.querySelector('nav').append(
    ...areas.map((n) => button(n, () => go(n))),
    button('Pay Bill', () => go('Payments'))
  );
  document.querySelector('.account').append(...areas.slice(1).map(n => link(n, n)));
  window.addEventListener('popstate', restoreRoute);
  window.addEventListener('hashchange', restoreRoute);
  document.querySelector('#confirm').onclick = () => run(confirmAction);
  await render();
});
