'use strict';
const { records: publicRecords } = require('./postal.cjs');
const { saveAddress } = require('./label-target.cjs');
const { shipDate, rates, purchase, next, find, fail, iso, services } = require('./shipping.cjs');
const { refundReason, requestRefund, pickupTerms, applyEvent } = require('./handover.cjs');

function validateSeed(ctx, d) {
  const account = ctx.binding.accounts.find(
    (a) => a.app_id === 'shipdesk' && a.account_id === d.account_id
  );
  if (!account || account.owner_person_id !== d.owner_person_id)
    fail('invalid_seed', 'Unbound sender account.');
  for (const rows of [d.catalog, d.drafts, d.quotes, d.labels, d.pickups, d.refunds, d.ledger]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length) fail('invalid_seed', 'Duplicate record ID.');
  }
  for (const entry of d.saved_addresses) find(d.catalog, entry.catalog_address_id);
  if (
    new Set(d.saved_addresses.map((a) => a.saved_address_id)).size !== d.saved_addresses.length ||
    new Set(d.labels.map((l) => l.purchase_sequence)).size !== d.labels.length
  )
    fail('invalid_seed', 'Ambiguous address or purchase identity.');
  for (const label of d.labels) {
    if (label.account_id !== d.account_id || label.purchase_sequence >= d.sequence)
      fail('invalid_seed', 'Invalid label owner or sequence.');
    find(d.catalog, label.origin_address_id);
    find(d.catalog, label.destination_address_id);
    const entries = d.ledger.filter((e) => e.label_id === label.id);
    if (
      entries.filter((e) => e.cents === label.cents).length !== 1 ||
      entries.filter((e) => e.cents === -label.cents).length !== (label.status === 'refunded' ? 1 : 0) ||
      entries.some((e) => Math.abs(e.cents) !== label.cents)
    )
      fail('invalid_seed', 'Label and postage ledger disagree.');
    if (d.refunds.filter((r) => r.label_id === label.id && r.status === 'pending').length > 1)
      fail('invalid_seed', 'Duplicate pending refund.');
  }
  for (const row of [...d.ledger, ...d.refunds]) find(d.labels, row.label_id);
  for (const pickup of d.pickups) for (const id of pickup.label_ids) find(d.labels, id);
  const booked = d.pickups.filter((p) => p.status === 'booked'),
    keys = booked.map((p) => JSON.stringify([p.origin_address_id, p.pickup_date]));
  if (new Set(keys).size !== keys.length)
    fail('invalid_seed', 'Duplicate active pickup for this address and date.');
}
function invalidate(d, id) {
  for (const q of d.quotes) if (q.draft_id === id && q.status === 'open') q.status = 'stale';
}
function summary(d, now) {
  return {
    account_id: d.account_id,
    now,
    catalog: d.catalog,
    services,
    saved_addresses: d.saved_addresses,
    drafts: d.drafts,
    quotes: d.quotes,
    labels: d.labels.map((l) => ({
      ...l,
      printable: l.status !== 'refunded' && Date.parse(now) <= Date.parse(l.print_until),
      refund_reason: refundReason(d, l, now)
    })),
    pickups: d.pickups,
    refunds: d.refunds,
    ledger: d.ledger,
    notices: d.notices
  };
}
// The full dashboard remains available for existing MCP callers.
function workspace(d, now, view, offset = 0, quoteId) {
  if (!view) return summary(d, now);
  const page = (rows) => rows.slice(offset, offset + 8);
  if (view === 'postal')
    return { total: publicRecords.length, records: structuredClone(page(publicRecords)) };
  const recent = (rows) => [...rows].reverse();
  const result = {
    now,
    catalog: d.catalog,
    saved_addresses: d.saved_addresses,
    notices: recent(d.notices).slice(0, 5)
  };
  const purchased = new Map(d.quotes.filter((q) => q.label_id).map((q) => [q.draft_id, q.label_id]));
  if (view === 'prepare') {
    result.total = d.drafts.length;
    result.drafts = page(recent(d.drafts)).map((row) => ({ ...row, purchased: purchased.has(row.id), label_id: purchased.get(row.id) || null }));
  }
  if (view === 'buy') {
    result.quotes = d.quotes.filter(
      (q) =>
        q.status === 'open' && !purchased.has(q.draft_id) &&
        Date.parse(q.expires_at) > Date.parse(now) &&
        Date.parse(q.options[0].handover_at) > Date.parse(now)
    );
    // Keep expired prices out of checkout. Only offer recovery for the requested quote.
    const selected = quoteId && d.quotes.find((q) => q.id === quoteId);
    const priceChanged = selected?.status === 'stale' &&
      selected.options[0].tariff_revision !== d.tariff_revision;
    if (selected && purchased.has(selected.draft_id)) {
      result.purchased_label_id = purchased.get(selected.draft_id);
    } else if (priceChanged || (selected?.status === 'open' && (
      Date.parse(selected.expires_at) <= Date.parse(now) ||
      Date.parse(selected.options[0].handover_at) <= Date.parse(now)
    ))) {
      const index = d.drafts.findIndex((draft) => draft.id === selected.draft_id);
      if (index >= 0) result.expired_quote = {
        draft_id: selected.draft_id,
        ...(priceChanged ? { price_changed: true, recipient: selected.options[0].destination.name } : {}),
        offset: Math.floor((d.drafts.length - 1 - index) / 8) * 8,
        handover_closed: Date.parse(selected.options[0].handover_at) <= Date.parse(now)
      };
    }
  }
  if (view === 'pickup' || view === 'refunds') {
    const rows = recent(view === 'pickup' ? d.pickups : d.refunds);
    result.total = rows.length;
    result[view === 'pickup' ? 'pickups' : 'refunds'] = page(rows);
    const relevant = new Set(
      view === 'pickup' ? page(rows).flatMap((p) => p.label_ids) : page(rows).map((r) => r.label_id)
    );
    result.labels = d.labels.flatMap((l) => {
      const eligible =
        view === 'refunds'
          ? !refundReason(d, l, now)
          : l.status === 'awaiting_handover' &&
            Date.parse(now) < Date.parse(l.ship_date + 'T08:00:00Z') &&
            !d.refunds.some((r) => r.label_id === l.id && r.status === 'pending');
      if (!relevant.has(l.id) && !eligible) return [];
      const booked = d.pickups.find((p) => p.status === 'booked' && p.label_ids.includes(l.id));
      return [
        {
          id: l.id,
          name: l.destination.name,
          tracking_id: l.tracking_id,
          origin: l.origin_address_id,
          eligible,
          booked: booked?.id || null
        }
      ];
    });
  }
  return result;
}
function historyLabel(d, label) {
  const request = d.refunds.find((r) => r.label_id === label.id && r.status === 'pending');
  return request ? { ...label, refund_requested_at: request.requested_at } : label;
}
function handleTool(ctx, d, name, a) {
  const now = ctx.virtual_now;
  let details;
  switch (name) {
    case 'shipdesk.dashboard':
      details = workspace(d, now, a.view, a.offset, a.quote_id);
      break;
    case 'shipdesk.labels.get':
      details = historyLabel(d, find(d.labels, a.id));
      break;
    case 'shipdesk.history': {
      const query = (a.query || '').trim().toLowerCase();
      const matches = d.labels.filter((l) =>
        [l.id, l.ship_date, shipDate.format(new Date(l.ship_date)), l.destination.name, l.tracking_id, l.status,
          l.status.replaceAll('_', ' ') + (historyLabel(d, l).refund_requested_at ? ' · refund requested' : '')
        ].some((v) =>
          v.toLowerCase().includes(query)
        )
      );
      const labels =
        a.limit || a.offset
          ? [...matches]
              .sort(
                (x, y) =>
                  y.purchased_at.localeCompare(x.purchased_at) || y.purchase_sequence - x.purchase_sequence
              )
              .slice(a.offset || 0, (a.offset || 0) + (a.limit || 100))
          : matches;
      details = { labels: labels.map((l) => historyLabel(d, l)), total: matches.length };
      break;
    }
    case 'shipdesk.pdf': {
      const l = find(d.labels, a.id);
      if (l.status === 'refunded') fail('label_refunded');
      if (Date.parse(now) > Date.parse(l.print_until)) fail('print_window_closed');
      if (!l.asset_id) fail('unavailable');
      details = ctx.assets.read(l.asset_id);
      break;
    }
    case 'shipdesk.address_save':
      if (a.remove) {
        const entry = d.saved_addresses.find(
          (s) => s.saved_address_id === a.saved_address_id && s.catalog_address_id === a.catalog_address_id
        );
        if (!entry) fail('target_not_found');
        if (
          d.drafts.some(({ parcel }) =>
            [parcel.origin, parcel.destination].some(
              (ref) => ref.saved_address_id === entry.saved_address_id
            )
          )
        )
          fail('address_in_use', 'This address is used by a saved draft.');
        d.saved_addresses = d.saved_addresses.filter((s) => s !== entry);
      } else d = saveAddress(d.catalog, d, a);
      details = { saved_addresses: d.saved_addresses };
      break;
    case 'shipdesk.draft_save': {
      const draft = a.id
        ? find(d.drafts, a.id)
        : { id: next(d, 'draft'), created_at: now, provenance: 'synthetic' };
      if (a.id && d.quotes.some(q => q.draft_id === a.id && q.label_id)) fail('quote_already_used');
      if (!a.id) d.drafts.push(draft);
      invalidate(d, draft.id);
      draft.parcel = a.parcel;
      details = draft;
      break;
    }
    case 'shipdesk.draft_delete':
      find(d.drafts, a.id);
      invalidate(d, a.id);
      d.drafts = d.drafts.filter((x) => x.id !== a.id);
      details = { deleted: a.id };
      break;
    case 'shipdesk.quote': {
      const draft = find(d.drafts, a.id);
      if (d.quotes.some((q) => q.draft_id === draft.id && q.label_id)) fail('quote_already_used');
      const quote = {
        id: next(d, 'quote'),
        draft_id: draft.id,
        status: 'open',
        created_at: now,
        provenance: 'synthetic',
        expires_at: iso(Date.parse(now) + 15 * 60000),
        options: rates(d, draft.parcel, now)
      };
      d.quotes.push(quote);
      details = quote;
      break;
    }
    case 'shipdesk.abandon': {
      const quote = find(d.quotes, a.id);
      if (quote.status !== 'open') fail('quote_unavailable');
      quote.status = 'abandoned';
      details = quote;
      break;
    }
    case 'shipdesk.purchase':
      details = purchase(ctx, d, find(d.quotes, a.id), a.service);
      break;
    case 'shipdesk.ship_again': {
      const original = find(d.labels, a.id);
      const parcel = structuredClone(original.parcel);
      parcel.origin = { catalog_address_id: original.origin_address_id };
      parcel.destination = { catalog_address_id: original.destination_address_id };
      details = { id: next(d, 'draft'), created_at: now, provenance: 'synthetic', parcel };
      d.drafts.push(details);
      break;
    }
    case 'shipdesk.pickup_preview':
      details = pickupTerms(d, a, now);
      break;
    case 'shipdesk.pickup_book': {
      const terms = pickupTerms(d, a, now);
      const p = a.id
        ? find(d.pickups, a.id)
        : { id: next(d, 'pickup'), created_at: now, provenance: 'synthetic', status: 'booked' };
      Object.assign(p, terms);
      if (!a.id) d.pickups.push(p);
      details = p;
      break;
    }
    case 'shipdesk.pickup_cancel': {
      const p = find(d.pickups, a.id);
      if (p.status !== 'booked' || Date.parse(now) >= Date.parse(p.cutoff)) fail('pickup_locked');
      p.status = 'cancelled';
      details = p;
      break;
    }
    case 'shipdesk.refund_preview': {
      const l = find(d.labels, a.id);
      details = {
        label_id: l.id,
        cents: l.cents,
        reason: refundReason(d, l, now),
        refund_before: l.refund_before
      };
      break;
    }
    case 'shipdesk.refund_request':
      details = requestRefund(d, find(d.labels, a.id), now);
      break;
    case 'shipdesk.refund_cancel': {
      const r = find(d.refunds, a.id);
      if (r.status !== 'pending') fail('refund_not_pending');
      r.status = 'cancelled';
      r.cancelled_at = now;
      details = r;
      break;
    }
    default:
      fail('invalid_arguments');
  }
  return { data: d, result: { details } };
}
const records = (d) => [
  ...publicRecords,
  ...d.drafts,
  ...d.labels,
  ...d.ledger,
  ...d.refunds,
  ...d.pickups
];
module.exports = {
  validateSeed,
  handleTool,
  applyEvent,
  records,
  objects: (d) => records(d).map((r) => r.id),
  references: () => [],
  assetReferences: (d) =>
    d.labels
      .filter((l) => l.asset_id && l.status !== 'refunded')
      .map((l) => ({
        object_type: 'label',
        object_id: l.id,
        asset_id: l.asset_id,
        available_until: l.print_until
      }))
};
