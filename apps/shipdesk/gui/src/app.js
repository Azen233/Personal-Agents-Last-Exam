import { el, download } from '/shared/client.js';
const pages = ['Prepare shipment', 'Buy postage', 'Shipping history', 'Package pickup', 'Postage refunds'];
const main = document.querySelector('#content'),
  status = document.querySelector('#status'),
  shell = document.querySelector('.app-shell');
let page = pages[0],
  state,
  version,
  csrf,
  allowed,
  editing,
  quoteId,
  pickupId,
  search = '',
  retry;
const money = (c) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
const address = (a) => [a.name, a.street, a.unit, a.city, a.postal].filter(Boolean).join(', ');
function note(text) {
  main.append(el('p', {}, text));
}
async function request(path, body) {
  const r = await fetch(
    path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Pale-CSRF': csrf || '' },
          body: JSON.stringify(body)
        }
      : {}
  );
  const value = await r.json();
  if (!r.ok) throw Error(value.error || r.statusText);
  return value;
}
async function call(name, args = {}, write = false) {
  if (write) {
    const key = JSON.stringify([name, args, version]);
    if (retry?.key !== key) retry = { key, id: crypto.randomUUID() };
    args = { ...args, expected_version: version, request_id: retry.id };
  }
  const result = await request('/api/call', { name: 'shipdesk.' + name, arguments: args });
  if (!['ok', 'committed'].includes(result.status)) throw Error(result.message || result.status);
  if (write) retry = null;
  version = result.version;
  return result.details;
}
async function run(action) {
  if (shell.inert) return;
  shell.inert = true;
  shell.setAttribute('aria-busy', 'true');
  status.textContent = '';
  try {
    await action();
  } catch (e) {
    status.textContent = e.message;
  } finally {
    shell.inert = false;
    shell.setAttribute('aria-busy', 'false');
  }
}
const button = (text, action) => el('button', { type: 'button', onclick: () => run(action) }, text);
function action(text, tool, fn) {
  if (allowed.includes('shipdesk.' + tool)) main.append(button(text, fn));
}
function field(label, input) {
  main.append(el('label', {}, label, ' ', input));
  input.setAttribute('aria-label', label);
  return input;
}
function input(label, type, value) {
  return field(label, el('input', { type, value }));
}
function select(label, options, value) {
  const s = field(label, el('select', {}, ...options.map(([v, t]) => el('option', { value: v }, t))));
  if (value) s.value = value;
  return s;
}
function title(s) {
  main.append(el('h3', {}, s));
}
async function show(msg = '') {
  state = await call('dashboard');
  document.querySelector('#heading').textContent = page;
  main.replaceChildren();
  for (const link of document.querySelectorAll('nav button'))
    link.setAttribute('aria-current', link.textContent === page ? 'page' : 'false');
  if (page === pages[0]) prepare();
  if (page === pages[1]) buy();
  if (page === pages[2]) await historyView();
  if (page === pages[3]) pickups();
  if (page === pages[4]) refunds();
  status.textContent = msg;
}
function prepare() {
  const draft = state.drafts.find((d) => d.id === editing),
    p = draft?.parcel || {};
  title(draft ? 'Edit ' + draft.id : 'Prepare a parcel');
  const choices = [
    ...state.catalog.map((a) => [a.id, address(a)]),
    ...state.saved_addresses.map((s) => [s.saved_address_id, 'Saved · ' + s.saved_address_id])
  ];
  const from = select(
    'From',
    choices,
    p.origin?.catalog_address_id || p.origin?.saved_address_id || 'addr-home'
  );
  const to = select(
    'To',
    choices,
    p.destination?.catalog_address_id || p.destination?.saved_address_id || 'addr-family'
  );
  const date = input(
    'Ship date',
    'date',
    p.ship_date || new Date(Date.parse(state.now) + 86400000).toISOString().slice(0, 10)
  );
  const kind = select(
    'Packaging',
    ['box', 'envelope', 'tube'].map((x) => [x, x]),
    p.package_type
  );
  const fields = [
    ['Weight (g)', 'weight_g', 500],
    ['Length (cm)', 'length_cm', 20],
    ['Width (cm)', 'width_cm', 15],
    ['Height (cm)', 'height_cm', 10]
  ].map(([label, key, v]) => [key, input(label, 'number', p[key] ?? v)]);
  const accepted = field('I confirm the complete postal addresses', el('input', { type: 'checkbox' }));
  accepted.checked = !!p.normalization_accepted;
  const ref = (v) =>
    state.catalog.some((a) => a.id === v) ? { catalog_address_id: v } : { saved_address_id: v };
  action('Save draft', 'draft_save', async () => {
    const parcel = {
      origin: ref(from.value),
      destination: ref(to.value),
      ship_date: date.value,
      package_type: kind.value,
      normalization_accepted: accepted.checked,
      ...Object.fromEntries(fields.map(([k, v]) => [k, Number(v.value)]))
    };
    const d = await call('draft_save', { ...(draft ? { id: draft.id } : {}), parcel }, true);
    editing = d.id;
    await show('Saved ' + d.id);
  });
  title('Drafts');
  for (const d of state.drafts) {
    note(d.id + ' · ' + d.parcel.ship_date);
    main.append(
      button('Edit ' + d.id, async () => {
        editing = d.id;
        await show();
      })
    );
    action('Compare rates for ' + d.id, 'quote', async () => {
      quoteId = (await call('quote', { id: d.id }, true)).id;
      page = pages[1];
      await show();
    });
    action('Delete ' + d.id, 'draft_delete', async () => {
      await call('draft_delete', { id: d.id }, true);
      editing = null;
      await show();
    });
  }
  if (editing)
    main.append(
      button('New draft', async () => {
        editing = null;
        await show();
      })
    );
  title('Address book');
  const alias = input('Saved name', 'text', '');
  const destination = select(
    'Catalog address',
    state.catalog.map((a) => [a.id, address(a)])
  );
  action('Save address', 'address_save', async () => {
    await call(
      'address_save',
      { saved_address_id: alias.value, catalog_address_id: destination.value },
      true
    );
    await show('Address saved');
  });
}
function buy() {
  const quotes = state.quotes.filter((q) => q.status === 'open');
  if (!quotes.length) {
    note('Compare rates from a shipment draft to review postage.');
    return;
  }
  const q = quotes.find((q) => q.id === quoteId) || quotes.at(-1);
  if (quotes.length > 1) {
    const picker = select(
      'Quote',
      quotes.map((q) => [q.id, q.id]),
      q.id
    );
    picker.onchange = () =>
      run(async () => {
        quoteId = picker.value;
        await show();
      });
  }
  title('Review postage');
  note(address(q.options[0].origin) + ' → ' + address(q.options[0].destination));
  const p = q.options[0].parcel;
  note(
    p.package_type + ' · ' + p.weight_g + ' g · ' + [p.length_cm, p.width_cm, p.height_cm].join(' × ') + ' cm'
  );
  note(
    'Ship and print by ' +
      q.options[0].handover_at +
      '. Unused postage may be requested back within 30 days of purchase.'
  );
  for (const o of q.options) {
    const row = el(
      'div',
      { class: 'metadata-line' },
      el('strong', {}, o.service.toUpperCase()),
      el(
        'div',
        {},
        el('strong', {}, money(o.cents)),
        el('small', {}, 'Estimated delivery ' + o.estimated_from + ' to ' + o.estimated_to)
      )
    );
    if (allowed.includes('shipdesk.purchase'))
      row.lastChild.append(
        button('Buy ' + o.service + ' ' + money(o.cents), async () => {
          const l = await call('purchase', { id: q.id, service: o.service }, true);
          page = pages[2];
          await show('Purchased ' + l.id);
        })
      );
    main.append(row);
  }
  action('Abandon quote', 'abandon', async () => {
    await call('abandon', { id: q.id }, true);
    page = pages[0];
    await show();
  });
}
async function historyView() {
  const query = input('Search shipping history', 'search', search);
  main.append(
    button('Search', async () => {
      search = query.value;
      await show();
    })
  );
  const rows = (await call('history', search ? { query: search } : {})).labels;
  if (!rows.length) note('No matching purchased labels.');
  for (const l of rows) {
    title(l.id + ' · ' + l.destination.name);
    note(l.tracking_id + ' · ' + l.status + ' · ' + l.ship_date + ' · ' + money(l.cents));
    note(address(l.origin) + ' → ' + address(l.destination));
    note('PDF SHA-256 ' + l.pdf_hash);
    for (const entry of state.ledger.filter((r) => r.label_id === l.id))
      note(entry.id + ' · ' + money(entry.cents));
    for (const scan of l.scans) note(scan.status + ' · ' + scan.facility_id + ' · ' + scan.at);
    if (Date.parse(state.now) <= Date.parse(l.print_until)) {
      action('Download ' + l.id, 'pdf', async () => {
        const file = await call('pdf', { id: l.id });
        download(
          file.filename,
          file.mime_type,
          Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))
        );
      });
      action('View printable PDF ' + l.id, 'pdf', async () => {
        const file = await call('pdf', { id: l.id });
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))], { type: file.mime_type })
        );
        const link = el(
          'a',
          { href: url, target: '_blank', rel: 'noopener' },
          'Open ' + file.filename + ' in the PDF viewer'
        );
        main.append(link);
        link.focus();
        link.addEventListener('click', () => setTimeout(() => URL.revokeObjectURL(url), 60000), {
          once: true
        });
      });
    } else note('Print window closed');
    action('Ship again ' + l.id, 'ship_again', async () => {
      editing = (await call('ship_again', { id: l.id }, true)).id;
      page = pages[0];
      await show();
    });
  }
}
function pickups() {
  for (const p of state.pickups) {
    title(p.id + ' · ' + p.status);
    note(
      p.origin_address_id +
        ' · ' +
        p.pickup_date +
        ' · ' +
        p.label_ids.join(', ') +
        ' · ' +
        (p.reason || p.instructions)
    );
    if (p.status === 'booked') {
      main.append(
        button('Edit ' + p.id, async () => {
          pickupId = p.id;
          await show();
        })
      );
      action('Cancel ' + p.id, 'pickup_cancel', async () => {
        await call('pickup_cancel', { id: p.id }, true);
        pickupId = null;
        await show();
      });
    }
  }
  title(pickupId ? 'Amend pickup' : 'Arrange pickup');
  const current = state.pickups.find((p) => p.id === pickupId),
    choices = state.labels
      .filter((l) => l.status === 'awaiting_handover')
      .map((l) => {
        const box = field(l.id, el('input', { type: 'checkbox' }));
        box.checked = current?.label_ids.includes(l.id) || false;
        return [l.id, box];
      });
  const instructions = input('Pickup instructions', 'text', current?.instructions || '');
  main.append(
    button('Preview pickup', async () => {
      const args = {
        label_ids: choices.filter(([, v]) => v.checked).map(([id]) => id),
        instructions: instructions.value,
        ...(pickupId ? { id: pickupId } : {})
      };
      const terms = await call('pickup_preview', args);
      note(
        terms.label_ids.length +
          ' packages · ' +
          terms.origin_address_id +
          ' · ' +
          terms.pickup_date +
          ' · ' +
          money(terms.cost_cents) +
          ' · ' +
          terms.instructions
      );
      for (const [, box] of choices) box.disabled = true;
      instructions.disabled = true;
      action('Confirm pickup', 'pickup_book', async () => {
        await call('pickup_book', args, true);
        pickupId = null;
        await show('Pickup booked');
      });
    })
  );
}
function refunds() {
  for (const r of state.refunds) {
    title(r.id + ' · ' + r.status);
    note(
      r.label_id +
        ' · ' +
        [r.ineligible_reason, r.accepted_at, r.reason].filter(Boolean).join(' ') +
        ' · credit ' +
        money(r.credit_cents || 0)
    );
    if (r.status === 'pending')
      action('Cancel ' + r.id, 'refund_cancel', async () => {
        await call('refund_cancel', { id: r.id }, true);
        await show();
      });
  }
  for (const l of state.labels) {
    main.append(
      button('Check refund for ' + l.id, async () => {
        const p = await call('refund_preview', { id: l.id });
        note(l.id + ' · ' + money(p.cents) + ' · ' + (p.reason || 'Eligible until ' + p.refund_before));
        if (!p.reason)
          action('Request refund for ' + l.id, 'refund_request', async () => {
            await call('refund_request', { id: l.id }, true);
            await show('Refund requested');
          });
      })
    );
  }
}
run(async () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('access');
  if (token) window.history.replaceState(null, '', location.pathname);
  csrf = (await request('/session', token ? { token } : undefined)).csrf;
  allowed = (await request('/api/tools')).tools.map((t) => t.name);
  for (const name of pages)
    document.querySelector('nav').append(
      button(name, async () => {
        page = name;
        pickupId = null;
        await show();
      })
    );
  document.querySelector('#refresh').onclick = () => run(() => show());
  await show();
});
