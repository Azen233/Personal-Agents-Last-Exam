import { el, download } from '/shared/client.js';
const pages = {
  prepare: ['/', 'Prepare shipment'],
  buy: ['/postage', 'Buy postage'],
  history: ['/history', 'Shipping history'],
  pickup: ['/pickup', 'Package pickup'],
  refunds: ['/refunds', 'Postage refunds']
};
const view = Object.keys(pages).find((k) => pages[k][0] === location.pathname);
const main = document.querySelector('#content'),
  shell = document.querySelector('.app-shell'),
  status = document.querySelector('#status');
const params = new URLSearchParams(location.search);
let state,
  version,
  csrf,
  allowed,
  retry,
  pickupId;
const start = Number(params.get('offset'));
let rememberForm, repeatUntil = 0;
let offset = Number.isInteger(start) && start > 0 && start <= 1000000 ? start : 0;
const quick = document.querySelector('.quick');
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && quick.open) {
    quick.open = false;
    quick.querySelector('summary').focus();
  }
});
const money = (c) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
const readable = (s) =>
  (s || '')
    .replace(/^shipdesk\./, '')
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());
const date = (s, time = false) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(time ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : {})
  }).format(new Date(s));
const addr = (a) => [a.name, a.street, a.unit, a.city, a.postal].filter(Boolean).join(', ');
const lookup = (ref) =>
  state.catalog.find(
    (a) =>
      a.id ===
      (ref.catalog_address_id ||
        state.saved_addresses.find((s) => s.saved_address_id === ref.saved_address_id)?.catalog_address_id)
  );
const href = (target, args = {}) =>
  pages[target][0] + (Object.keys(args).length ? '?' + new URLSearchParams(args) : '');
const go = (target, args) => location.assign(href(target, args));
const link = (name, target, args) => el('a', { href: href(target, args) }, name);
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
  if (!['ok', 'committed'].includes(result.status))
    throw Object.assign(Error(result.message || result.status), { code: result.status });
  if (write) retry = null;
  version = result.version;
  return result.details;
}
const messages = {
  stale_version: 'This shipment changed. Refresh to see the latest details before trying again.',
  target_not_found: 'This item is no longer available. Refresh to see the latest changes.',
  address_in_use: 'Change the address on saved drafts before removing it.',
  invalid_arguments: 'Check the information you entered and try again.',
  rate_date_unavailable: 'Rates are available through January 17, 2027. Choose an earlier ship date.',
  quote_unavailable: 'This quote has expired or changed. Compare rates again.',
  quote_already_used: 'This quote was already used. Check shipping history.',
  payment_declined: 'Payment was declined. Check your payment method.',
  pickup_locked: 'The cutoff for changing this pickup has passed.',
  pickup_already_booked: 'A pickup is already scheduled. Edit the existing pickup instead.',
  ineligible_label: 'Choose a package that is still available for pickup.',
  label_refunded: 'This label was refunded and can no longer be printed.',
  print_window_closed: 'The deadline for printing this label has passed.',
  refund_not_pending: 'This request is no longer pending. Refresh to check the decision.',
  popup_blocked: 'Allow pop-ups to open the printable label or download it instead.'
};
function showError(node, error) {
  node.textContent = Object.hasOwn(messages, error.code)
    ? messages[error.code]
    : 'We could not complete this action. Refresh to check your latest changes before trying again.';
  if (['stale_version', 'target_not_found'].includes(error.code))
    node.append(' ', btn('Refresh', () => show('Updated'), true));
  node.scrollIntoView({ block: 'nearest' });
}
async function run(action) {
  if (shell.inert) return;
  shell.inert = true;
  shell.setAttribute('aria-busy', 'true');
  status.textContent = '';
  try {
    await action();
  } catch (e) {
    showError(status, e);
  } finally {
    shell.inert = false;
    shell.setAttribute('aria-busy', 'false');
  }
}

const btn = (name, fn, secondary = false) =>
  el('button', { type: 'button', class: secondary ? 'secondary' : '', onclick: () => run(fn) }, name);
const can = (tool) => allowed.includes('shipdesk.' + tool);
function writeButton(name, tool, fn) {
  if (!can(tool)) return null;
  const button = btn(name, fn);
  // A tap can land on a different draft when the list collapses after a write.
  const delay = repeatUntil - performance.now();
  if (delay > 0 && ['draft_delete', 'draft_save'].includes(tool)) {
    button.disabled = true;
    setTimeout(() => { button.disabled = false; }, delay);
  }
  return button;
}
const text = (s) => el('p', {}, s);
const panel = (heading, ...nodes) => el('section', { class: 'panel' }, el('h2', {}, heading), ...nodes);
const group = (...nodes) => el('div', { class: 'buttons' }, ...nodes);
const field = (name, node) => el('label', {}, name, node);
const select = (pairs, value) => {
  const node = el('select', {}, ...pairs.map(([key, name]) => el('option', { value: key }, name)));
  if (value) node.value = value;
  return node;
};
function paginate(total) {
  if (total <= 8) return;
  const jump = (n) => {
    const args = Object.fromEntries(params);
    delete args.label;
    go(view, { ...args, offset: n });
  };
  main.append(
    group(
      offset > 0 ? btn('Previous page', () => jump(Math.max(0, offset - 8)), true) : null,
      el('span', {}, offset + 1 + '–' + Math.min(offset + 8, total) + ' of ' + total),
      offset + 8 < total ? btn('Next page', () => jump(offset + 8), true) : null
    )
  );
}
function draftForm(previous) {
  const target = state.drafts.find((d) => d.id === params.get('edit'));
  const draft = target?.purchased ? null : target,
    local = previous?.id === draft?.id ? previous : null,
    p = draft?.parcel || {};
  const options = [
    ...state.catalog.map((a) => [a.id, addr(a)]),
    ...state.saved_addresses.map((s) => [s.saved_address_id, (s.display_name || 'Address book') + ' · ' + addr(lookup(s))])
  ];
  const from = select(options, p.origin?.catalog_address_id || p.origin?.saved_address_id || 'addr-home');
  const to = select(
    options,
    p.destination?.catalog_address_id || p.destination?.saved_address_id || 'addr-family'
  );
  const ref = (id) =>
    state.catalog.some((a) => a.id === id) ? { catalog_address_id: id } : { saved_address_id: id };
  const confirmed = el('input', { type: 'checkbox' });
  confirmed.checked = !!p.normalization_accepted;
  if (local) {
    if (options.some(([id]) => id === local.from)) from.value = local.from;
    if (options.some(([id]) => id === local.to)) to.value = local.to;
    confirmed.checked = local.checked && from.value === local.from && to.value === local.to &&
      addr(lookup(ref(from.value))) === local.sender && addr(lookup(ref(to.value))) === local.recipient;
  }
  function addressBlock(name, node) {
    const normalized = el('address', {}, addr(lookup(ref(node.value))));
    node.onchange = () => {
      confirmed.checked = false;
      normalized.textContent = addr(lookup(ref(node.value)));
    };
    return el('div', {}, field(name, node), normalized);
  }
  const shipDate = el('input', {
    type: 'date',
    required: true,
    value: local ? local.date : p.ship_date || new Date(Date.parse(state.now) + 86400000).toISOString().slice(0, 10)
  });
  const kind = select(
    ['box', 'envelope', 'tube'].map((k) => [k, readable(k)]),
    local?.kind || p.package_type
  );
  const picture = el('div', { class: 'pack-photo' });
  function showPackaging() {
    const descriptions = {
      box: 'Open corrugated cardboard box',
      envelope: 'Padded mailing envelope',
      tube: 'Cardboard mailing tube'
    };
    picture.replaceChildren(el('img', {
      src: '/images/' + kind.value + '.jpg', alt: descriptions[kind.value]
    }));
    if (kind.value === 'tube')
      picture.append(el('small', {}, 'Use the tube diameter for both width and height.'));
  }
  kind.onchange = showPackaging;
  showPackaging();
  const sizes = [
    ['weight_g', 'Weight (g)', 500, 30000],
    ['length_cm', 'Length (cm)', 20, 100],
    ['width_cm', 'Width (cm)', 15, 100],
    ['height_cm', 'Height (cm)', 10, 100]
  ];
  const numbers = sizes.map(([key, , val, max]) =>
    el('input', { type: 'number', required: true, min: 1, max, value: p[key] ?? val })
  );
  if (local) numbers.forEach((n, i) => { n.value = local.values[i]; });
  const parcelValues = () => ({
    id: draft?.id, from: from.value, to: to.value, date: shipDate.value, kind: kind.value,
    sender: addr(lookup(ref(from.value))), recipient: addr(lookup(ref(to.value))),
    checked: confirmed.checked, values: numbers.map(n => n.value)
  });
  const issue = params.get('issue');
  const problems = {
    missing_apartment: [
      lookup(ref(from.value)).requires_unit && !lookup(ref(from.value)).unit ? from : to,
      'Choose an address with an apartment number.'
    ],
    address_confirmation_required: [
      confirmed,
      'Check the normalized addresses and confirm them before comparing rates.'
    ],
    rate_date_unavailable: [shipDate, messages.rate_date_unavailable],
    invalid_ship_date: [shipDate, 'Choose a date with an open handover window.'],
    invalid_weight: [
      numbers[0],
      'Check the package weight and dimensions against the 30 kg billable limit.'
    ],
    invalid_dimensions: [numbers[1], 'Each package dimension must be between 1 and 100 cm.']
  };
  const problem = Object.hasOwn(problems, issue) && problems[issue];
  const save = async () => {
    if (!shipDate.reportValidity()) return;
    for (const node of numbers) {
      if (!node.reportValidity()) return;
    }
    const parcel = {
      origin: ref(from.value),
      destination: ref(to.value),
      ship_date: shipDate.value,
      package_type: kind.value,
      normalization_accepted: confirmed.checked,
      ...Object.fromEntries(sizes.map(([key], i) => [key, Number(numbers[i].value)]))
    };
    await call('draft_save', { ...(draft ? { id: draft.id } : {}), parcel }, true);
    if (params.has('issue')) {
      params.delete('issue');
      history.replaceState(null, '', href('prepare', Object.fromEntries(params)));
    }
    repeatUntil = performance.now() + 1050;
    await show('Draft saved', true);
  };
  if (target?.purchased) {
    main.append(panel('Postage already purchased', group(
      link('View shipment', 'history', { label: target.label_id }), link('New draft', 'prepare'))));
  } else main.append(
    panel(
      '1. Sender and recipient',
      el('div', { class: 'grid' }, addressBlock('From', from), addressBlock('To', to)),
      field('I confirm the complete postal addresses', confirmed)
    ),
    panel(
      '2. Package details',
      el('div', { class: 'line' }, picture, field('Packaging', kind), field('Ship date', shipDate)),
      el('div', { class: 'measures' }, ...sizes.map(([, name], i) => field(name, numbers[i]))),
      group(
        writeButton(draft ? 'Update draft' : 'Save draft', 'draft_save', save),
        draft ? link('New draft', 'prepare') : null
      )
    )
  );
  if (draft && problem) {
    const [input, message] = problem;
    input.setAttribute('aria-invalid', 'true');
    input.parentNode.append(el('span', { class: 'error', role: 'alert' }, message));
    input.parentNode.scrollIntoView({ block: 'center' });
    input.focus();
  }
  const drafts = panel('3. Saved shipments');
  if (!state.drafts.length) drafts.append(text('Save a parcel to compare postage.'));
  for (const d of state.drafts) {
    const error = el('span', { class: 'error', role: 'alert' });
    const recipient = lookup(d.parcel.destination);
    drafts.append(
      el(
        'div',
        { class: 'line' },
        el('strong', {}, recipient.name + ' · ' + date(d.parcel.ship_date)),
        d.purchased ? el('small', {}, 'Postage already purchased') : null,
        d.purchased ? link('View shipment', 'history', { label: d.label_id })
          : link('Edit draft', 'prepare', { edit: d.id, offset }),
        d.purchased ? null : writeButton('Compare rates', 'quote', async () => {
          try {
            const q = await call('quote', { id: d.id }, true);
            go('buy', { quote: q.id });
          } catch (e) {
            if (
              [
                'missing_apartment',
                'address_confirmation_required',
                'invalid_ship_date',
                'rate_date_unavailable',
                'invalid_weight',
                'invalid_dimensions'
              ].includes(e.code)
            ) {
              go('prepare', { edit: d.id, offset, issue: e.code });
            } else showError(error, e);
          }
        }),
        writeButton('Delete draft', 'draft_delete', async () => {
          if (!window.confirm('Delete the draft for ' + recipient.name + ' dated ' + date(d.parcel.ship_date) + '?')) return;
          await call('draft_delete', { id: d.id }, true);
          repeatUntil = performance.now() + 1050;
          await show('Draft deleted');
        }),
        error
      )
    );
  }
  main.append(drafts);
  paginate(state.total);
  const book = el('details', {}, el('summary', {}, 'Address book'));
  for (const s of state.saved_addresses)
    book.append(
      el(
        'div',
        { class: 'line' },
        el('strong', {}, s.display_name || lookup(s).name),
        addr(s.display_name ? lookup(s) : { ...lookup(s), name: '' }),
        writeButton('Remove address', 'address_save', async () => {
          await call('address_save', { ...s, remove: true }, true);
          await show('Address removed');
        })
      )
    );
  const alias = el('input', { maxlength: 240, required: true }),
    nameError = el('span', { class: 'error', role: 'alert' }),
    entry = select(state.catalog.map((a) => [a.id, addr(a)]));
  alias.oninput = () => {
    nameError.textContent = '';
    alias.removeAttribute('aria-invalid');
  };
  if (previous?.book) {
    alias.value = previous.book.alias;
    entry.value = previous.book.entry;
    book.open = previous.book.open;
  }
  rememberForm = () => ({
    ...parcelValues(), book: { alias: alias.value, entry: entry.value, open: book.open }
  });
  if (can('address_save')) book.append(
    field('Saved name', alias),
    nameError,
    field('Catalog address', entry),
    writeButton('Save address', 'address_save', async () => {
      const name = alias.value.trim();
      if (!name) {
        alias.setAttribute('aria-invalid', 'true');
        nameError.textContent = 'Enter a name for this address.';
        return;
      }
      const existing = state.saved_addresses.find((row) => row.display_name === name);
      await call('address_save', {
        saved_address_id: existing?.saved_address_id || crypto.randomUUID(),
        display_name: name,
        catalog_address_id: entry.value
      }, true);
      alias.value = '';
      book.open = false;
      await show('Address saved');
    })
  );
  main.append(book);
  if (params.get('book') === 'open') {
    book.open = true;
    book.scrollIntoView();
  }
}
function postage() {
  const quoteId = params.get('quote');
  const q = quoteId ? state.quotes.find((q) => q.id === quoteId) : state.quotes.at(-1);
  if (state.purchased_label_id) {
    main.append(panel('Postage already purchased',
      link('View shipment', 'history', { label: state.purchased_label_id })));
    return;
  }
  if (state.expired_quote) {
    const { draft_id, handover_closed, price_changed, recipient } = state.expired_quote;
    main.append(
      panel(
        handover_closed ? 'The handover window has closed' : price_changed ? 'Postage rates changed' : 'This quote expired',
        text(handover_closed
          ? 'Choose a new ship date for this draft before comparing rates.'
          : price_changed ? 'Compare updated rates for your saved shipment to ' + recipient + '.'
          : 'Quotes last 15 minutes. Compare rates again for the same saved shipment.'),
        group(
          handover_closed ? null : writeButton('Compare rates', 'quote', async () => {
            const next = await call('quote', { id: draft_id }, true);
            go('buy', { quote: next.id });
          }),
          link('Edit draft', 'prepare', { edit: draft_id, offset: state.expired_quote.offset })
        )
      )
    );
    return;
  }
  if (!q) {
    main.append(
      panel(
        'Start with a shipment',
        text('Save a draft and compare rates to get a 15-minute postage quote.'),
        link('Prepare shipment', 'prepare')
      )
    );
    return;
  }
  if (state.quotes.length > 1) {
    const picker = select(
      state.quotes.map((r) => [r.id, r.options[0].destination.name + ' · ' + date(r.created_at, true)]),
      q.id
    );
    picker.onchange = () => go('buy', { quote: picker.value });
    main.append(field('Shipment quote', picker));
  }
  const o = q.options.find((o) => o.service === params.get('service'));
  if (!o) {
    const sample = q.options[0];
    main.append(
      panel('Compare postage', text(sample.origin.city + ' ' + sample.origin.postal + ' → ' +
        sample.destination.city + ' ' + sample.destination.postal + ' · ' + sample.parcel.weight_g +
        ' g · ' + readable(sample.parcel.package_type) + ' · Ships ' + date(sample.ship_date))),
      el('div', { class: 'service-list' }, ...q.options.map((item) =>
        el('section', { class: 'service-row' },
          el('img', { src: '/images/' + item.parcel.package_type + '.jpg', alt: readable(item.parcel.package_type) }),
          el('h2', {}, readable(item.service)),
          el('div', {}, el('small', {}, 'Handover'), 'Drop off or pickup'),
          el('div', {}, el('small', {}, 'Earliest delivery'), date(item.estimated_from)),
          el('div', {}, el('small', {}, 'Estimated by'), date(item.estimated_to)),
          el('div', {}, el('small', {}, 'Postage'), el('strong', {}, money(item.cents))),
          link('Review ' + readable(item.service), 'buy', { quote: q.id, service: item.service })
        )
      )),
      text('Estimates use distance-based zones. Review a service before confirming payment.')
    );
  } else {
    const p = o.parcel;
    main.append(
      panel(
        'Review and confirm purchase',
        el(
          'div',
          { class: 'grid' },
          el('div', {}, el('h3', {}, 'Ship from'), text(addr(o.origin))),
          el('div', {}, el('h3', {}, 'Ship to'), text(addr(o.destination)))
        ),
        text(
          readable(o.service) +
            ' · ' +
            readable(p.package_type) +
            ' · ' +
            p.weight_g +
            ' g · ' +
            [p.length_cm, p.width_cm, p.height_cm].join(' × ') +
            ' cm'
        ),
        text(
          'Print and hand over by ' +
            date(o.print_until, true) +
            '. Unused postage is eligible for a refund request within 30 days, before carrier acceptance.'
        ),
        el('h2', {}, 'Total postage ' + money(o.cents)),
        group(
          writeButton('Confirm purchase', 'purchase', async () => {
            try {
              const l = await call('purchase', { id: q.id, service: o.service }, true);
              go('history', { label: l.id });
            } catch (error) {
              if (!['stale_version', 'quote_unavailable', 'quote_already_used', 'invalid_ship_date'].includes(error.code)) throw error;
              // Advancing the host clock also changes the version. Never retry a charge.
              await show();
              if (!state.expired_quote && !state.purchased_label_id) throw error;
            }
          }),
          link('Change service', 'buy', { quote: q.id })
        )
      )
    );
  }
  main.append(
    writeButton('Abandon quote', 'abandon', async () => {
      await call('abandon', { id: q.id }, true);
      go('prepare');
    }) || ''
  );
}
function ticket(l) {
  return el(
    'div',
    { class: 'shipping-label' },
    el('header', {}, 'SHIPDESK  /  ' + readable(l.service)),
    el('strong', {}, 'NOT VALID FOR POSTAGE'),
    text('FROM  ' + addr(l.origin)),
    el('strong', {}, 'SHIP TO  ' + addr(l.destination)),
    el('p', { class: 'tracking' }, 'Tracking ' + l.tracking_id)
  );
}
async function historyView() {
  const search = params.get('q') || '',
    query = el('input', {
      type: 'search',
      'aria-label': 'Search shipping history',
      value: search,
      placeholder: 'Recipient, tracking, date or status',
      name: 'q'
    });
  main.append(
    el(
      'form',
      { class: 'search', action: '/history', method: 'get' },
      query,
      el('button', { type: 'submit' }, 'Search')
    )
  );
  const { labels, total } = await call('history', {
    ...(search ? { query: search } : {}),
    offset,
    limit: 8
  });
  if (params.get('search') === 'open') query.focus();
  const requested = params.get('label');
  let l = requested === null ? labels[0] : labels.find((row) => row.id === requested);
  if (!l && requested !== null) {
    if (requested.trim() && requested.length <= 240 && can('labels.get')) {
      try {
        l = await call('labels.get', { id: requested });
      } catch (error) {
        if (error.code !== 'target_not_found') throw error;
      }
    }
    if (!l) {
      main.append(panel('Shipment not found', link('View shipping history', 'history')));
      return;
    }
  }
  if (!l) {
    main.append(search.trim()
      ? panel('No shipments match your search', link('View all shipments', 'history'))
      : panel('No shipments found', link('Prepare a parcel', 'prepare')));
    return;
  }
  const table = el(
    'table',
    {},
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        ...['Recipient', 'Ship date', 'Service', 'Postage', 'Status', ''].map((v) =>
          el('th', { scope: 'col' }, v)
        )
      )
    )
  );
  const body = el('tbody', {});
  table.append(body);
  for (const l of labels)
    body.append(
      el(
        'tr',
        { 'aria-current': l.id === requested ? 'true' : null },
        ...[
          l.destination.name,
          date(l.ship_date),
          readable(l.service),
          money(l.cents),
          l.refund_requested_at ? readable(l.status) + ' · Refund requested' : readable(l.status),
          link('Details', 'history', { label: l.id, ...(search ? { q: search } : {}), offset })
        ].map((v) => el('td', {}, v))
      )
    );
  if (labels.length) {
    main.append(el('div', { class: 'panel table-scroll' }, table));
    paginate(total);
  }
  const detail = panel(
    'Shipment details',
    el(
      'div',
      { class: 'grid' },
      ticket(l),
      el(
        'div',
        {},
        el('h3', {}, readable(l.status)),
        text('Purchased ' + date(l.purchased_at, true)),
        text('Postage charged ' + money(l.cents)),
        l.refund_requested_at ? text('Refund requested · ' + date(l.refund_requested_at, true)) : null,
        l.status === 'refunded' ? text('Postage credited ' + money(l.cents)) : null,
        ...l.scans.map((s) => text(readable(s.status) + ' · ' + s.facility_id + ' · ' + date(s.at, true)))
      )
    )
  );
  const actions = group();
  detail.append(actions);
  if (l.status === 'refunded') detail.append(text('Refunded label · Printing unavailable'));
  else if (Date.parse(state.now) <= Date.parse(l.print_until) && can('pdf')) {
    const bytes = async () => {
      const f = await call('pdf', { id: l.id });
      return [f, Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))];
    };
    actions.append(
      btn('Download label', async () => {
        const [f, b] = await bytes();
        download(f.filename, f.mime_type, b);
      }),
      btn(
        'View printable PDF',
        async () => {
          const win = window.open('about:blank', '_blank');
          if (!win) throw Object.assign(new Error(), { code: 'popup_blocked' });
          win.opener = null;
          try {
            const [f, b] = await bytes();
            const u = URL.createObjectURL(new Blob([b], { type: f.mime_type }));
            win.location.replace(u);
            setTimeout(() => URL.revokeObjectURL(u), 60000);
          } catch (e) {
            win.close();
            throw e;
          }
        },
        true
      )
    );
  } else detail.append(text('Print window closed'));
  if (can('ship_again'))
    actions.append(
      btn(
        'Ship again',
        async () => {
          const d = await call('ship_again', { id: l.id }, true);
          go('prepare', { edit: d.id });
        },
        true
      )
    );
  main.append(detail);
  if (requested) detail.scrollIntoView({ block: 'start' });
}
function pickups(previous) {
  const current = state.pickups.find((p) => p.id === pickupId),
    labels = state.labels.filter((l) => l.eligible && (!l.booked || l.booked === pickupId));
  const entries = labels.map((l) => {
    const box = el('input', { type: 'checkbox' });
    box.checked = !!current?.label_ids.includes(l.id);
    return [l, box];
  });
  const instructions = el('input', { value: current?.instructions || '', maxlength: 240 });
  const origin = select(
    state.catalog.filter((a) => !a.requires_unit || a.unit).map((a) => [a.id, addr(a)]),
    current?.origin_address_id || labels[0]?.origin || 'addr-home'
  );
  if (previous && previous.id === pickupId) {
    instructions.value = previous.instructions;
    if (!current) origin.value = previous.origin;
    for (const [l, box] of entries) box.checked = previous.selected.includes(l.id);
  }
  rememberForm = () => ({
    id: pickupId, origin: origin.value, instructions: instructions.value,
    selected: entries.filter(([, box]) => box.checked).map(([l]) => l.id)
  });
  const locationFields = el('div', { class: 'grid' });
  function updateOrigin() {
    const a = state.catalog.find((a) => a.id === origin.value);
    locationFields.replaceChildren(
      ...[
        ['Street address', a.street],
        ['Apartment or suite', a.unit || '—'],
        ['City', a.city],
        ['ZIP Code', a.postal]
      ].map(([name, value]) => field(name, el('input', { value, readonly: true })))
    );
    for (const [l, box] of entries) {
      box.parentNode.hidden = l.origin !== a.id;
      if (box.parentNode.hidden) box.checked = false;
    }
  }
  const addressStep = panel(
    '1. Where should we pick up your packages?',
    field('Pickup location', origin),
    locationFields
  );
  const selection = panel(
    '2. Select packages',
    ...entries.map(([l, box]) => field(l.name + ' · ' + l.tracking_id, box))
  );
  if (!entries.length)
    selection.append(
      text('No packages are ready for pickup at this time.'),
      link('Prepare shipment', 'prepare')
    );
  const details = panel('3. Pickup instructions', field('Pickup instructions', instructions));
  const preview = el('div', {});
  const selectionError = el('span', { class: 'error', role: 'alert' });
  selection.append(selectionError);
  selection.onchange = () => { selectionError.textContent = ''; };
  const review = btn('Preview pickup', async () => {
    const args = {
      label_ids: entries.filter(([, b]) => b.checked).map(([l]) => l.id),
      instructions: instructions.value,
      ...(current ? { id: current.id } : {})
    };
    if (!args.label_ids.length || args.label_ids.length > 5) {
      selectionError.textContent = 'Select 1 to 5 packages at this pickup location.';
      selectionError.scrollIntoView({ block: 'nearest' });
      return;
    }
    const t = await call('pickup_preview', args);
    for (const [, box] of entries) box.disabled = true;
    origin.disabled = instructions.disabled = review.disabled = true;
    preview.replaceChildren(
      panel(
        'Confirm your pickup',
        text(addr(state.catalog.find((a) => a.id === t.origin_address_id))),
        text(date(t.pickup_date) + ' · ' + t.label_ids.length + (t.label_ids.length === 1 ? ' package · ' : ' packages · ') + money(t.cost_cents)),
        text(t.instructions),
        group(
          writeButton('Confirm pickup', 'pickup_book', async () => {
            await call('pickup_book', args, true);
            pickupId = null;
            await show('Pickup booked', true);
          }),
          btn(
            'Back to edit',
            async () => {
              for (const [, box] of entries) box.disabled = false;
              origin.disabled = instructions.disabled = review.disabled = false;
              preview.replaceChildren();
            },
            true
          )
        )
      )
    );
  });
  review.disabled = !entries.length;
  details.append(review);
  main.append(addressStep, selection, details, preview);
  origin.onchange = updateOrigin;
  origin.disabled = !!current;
  updateOrigin();
  const list = panel('Scheduled and past pickups');
  if (!state.pickups.length) list.append(text('Your pickup appointments will appear here.'));
  for (const p of state.pickups) {
    const row = el(
      'div',
      { class: 'line' },
      el('strong', {}, date(p.pickup_date) + ' · ' + readable(p.status)),
      addr(state.catalog.find((a) => a.id === p.origin_address_id)),
      text(p.reason || p.instructions || '')
    );
    if (p.status === 'booked' && Date.parse(state.now) < Date.parse(p.cutoff))
      row.append(
        group(
          writeButton('Edit pickup', 'pickup_book', async () => {
            pickupId = p.id;
            await show('', true);
          }),
          writeButton('Cancel pickup', 'pickup_cancel', async () => {
            await call('pickup_cancel', { id: p.id }, true);
            pickupId = null;
            await show('Pickup cancelled', true);
          })
        )
      );
    list.append(row);
  }
  main.append(list);
  paginate(state.total);
}
function refunds() {
  const options = state.labels.filter((l) => l.eligible);
  const preview = el('div', {}),
    box = panel(
      'Request unused postage',
      text('Choose unused postage to review eligibility and the amount before requesting a refund.')
    );
  if (options.length) {
    const picker = select(options.map((l) => [l.id, l.name + ' · ' + l.tracking_id]));
    picker.onchange = () => preview.replaceChildren();
    box.append(
      field('Shipment', picker),
      btn('Check refund', async () => {
        const id = picker.value,
          p = await call('refund_preview', { id });
        preview.replaceChildren(
          text(
            money(p.cents) +
              ' · ' +
              (p.reason ? readable(p.reason) : 'Request by ' + date(p.refund_before, true))
          )
        );
        if (!p.reason && can('refund_request'))
          preview.append(
            btn('Request refund', async () => {
              await call('refund_request', { id }, true);
              await show('Refund requested');
            })
          );
      }),
      preview
    );
  } else box.append(text('There are no eligible labels.'));
  main.append(box);
  const past = panel('Refund activity');
  if (!state.refunds.length) past.append(text('No requests yet.'));
  for (const r of state.refunds) {
    const l = state.labels.find((l) => l.id === r.label_id);
    past.append(
      el(
        'div',
        { class: 'refund-row' },
        el('div', {}, el('strong', {}, readable(r.status) + ' · ' + l.name),
          el('span', { class: 'refund-tracking' }, l.tracking_id)),
        el('div', {},
          el('span', {}, r.reason || (r.ineligible_reason ? readable(r.ineligible_reason) : 'Refund requested')),
          r.accepted_at ? el('small', {}, 'Carrier accepted · ' + date(r.accepted_at, true)) : null,
          el('small', {}, (r.decided_at ? 'Decision · ' : 'Requested · ') + date(r.decided_at || r.requested_at, true))),
        el('strong', { class: 'refund-credit' }, r.status === 'pending' ? 'Credit pending' : 'Credit ' + money(r.credit_cents || 0)),
        r.status === 'pending'
          ? writeButton('Cancel request', 'refund_cancel', async () => {
              await call('refund_cancel', { id: r.id }, true);
              await show('Request cancelled');
            })
          : null
      )
    );
  }
  main.append(past);
  paginate(state.total);
}
async function show(message = '', reset = false) {
  const previous = reset ? null : rememberForm?.();
  const quoteId = view === 'buy' && params.get('quote');
  state = await call('dashboard', {
    view, offset,
    ...(quoteId && quoteId.length <= 240 ? { quote_id: quoteId } : {})
  });
  if (view === 'prepare' && offset && !state.drafts.length) {
    offset = Math.max(0, Math.floor((state.total - 1) / 8) * 8);
    params.set('offset', offset);
    history.replaceState(null, '', href(view, Object.fromEntries(params)));
    state = await call('dashboard', { view, offset });
  }
  rememberForm = null;
  main.replaceChildren();
  await { prepare: draftForm, buy: postage, history: historyView, pickup: pickups, refunds }[view](previous);
  const notices = document.querySelector('#notices');
  notices.replaceChildren();
  if (state.notices.length)
    notices.append(
      el(
        'details',
        { class: 'notice', open: true },
        el('summary', {}, 'Recent notices'),
        ...state.notices.map((n) => text(readable(n.operation) + ' · ' + date(n.at, true)))
      )
    );
  status.textContent = message;
  if (message) status.scrollIntoView({ block: 'nearest' });
}
run(async () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('access');
  if (token) history.replaceState(null, '', location.pathname + location.search);
  csrf = (await request('/session', token ? { token } : undefined)).csrf;
  allowed = (await request('/api/tools')).tools.map((t) => t.name);
  for (const [id, [path, name]] of Object.entries(pages))
    document
      .querySelector('nav')
      .append(el('a', { href: path, 'aria-current': id === view ? 'page' : null }, name));
  if (!view) {
    document.title = 'Page not found | ShipDesk';
    document.querySelector('#heading').textContent = 'Page not found';
    document.querySelector('#refresh').hidden = true;
    main.replaceChildren(panel('We couldn’t find that page', link('Prepare shipment', 'prepare')));
    return;
  }
  document.querySelector('#heading').textContent = pages[view][1];
  document.title = pages[view][1] + ' | ShipDesk';
  document.querySelector('#refresh').onclick = () => run(() => show('Updated'));
  await show();
});
