'use strict';
const { saveAddress } = require('./label-target.cjs');
const { rates, purchase, next, find, fail, iso, services } = require('./shipping.cjs');
const { refundReason, requestRefund, pickupTerms, applyEvent } = require('./handover.cjs');

function validateSeed(ctx, d) {
  const account = ctx.binding.accounts.find((a) => a.app_id === 'shipdesk' && a.account_id === d.account_id);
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
      printable: Date.parse(now) <= Date.parse(l.print_until),
      refund_reason: refundReason(d, l, now)
    })),
    pickups: d.pickups,
    refunds: d.refunds,
    ledger: d.ledger,
    notices: d.notices
  };
}
function handleTool(ctx, d, name, a) {
  const now = ctx.virtual_now;
  let details;
  switch (name) {
    case 'shipdesk.dashboard':
      details = summary(d, now);
      break;
    case 'shipdesk.labels.get':
      details = find(d.labels, a.id);
      break;
    case 'shipdesk.history': {
      const query = (a.query || '').toLowerCase();
      details = {
        labels: d.labels.filter((l) =>
          [l.id, l.ship_date, l.destination.name, l.tracking_id, l.status].some((v) =>
            v.toLowerCase().includes(query)
          )
        )
      };
      break;
    }
    case 'shipdesk.pdf': {
      const l = find(d.labels, a.id);
      if (Date.parse(now) > Date.parse(l.print_until)) fail('print_window_closed');
      if (!l.asset_id) fail('unavailable');
      details = ctx.assets.read(l.asset_id);
      break;
    }
    case 'shipdesk.address_save':
      d = saveAddress(d.catalog, d, a);
      details = { saved_addresses: d.saved_addresses };
      break;
    case 'shipdesk.draft_save': {
      const draft = a.id
        ? find(d.drafts, a.id)
        : { id: next(d, 'draft'), created_at: now, provenance: 'synthetic' };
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
const records = (d) => [...d.drafts, ...d.labels, ...d.ledger, ...d.refunds, ...d.pickups];
module.exports = {
  validateSeed,
  handleTool,
  applyEvent,
  records,
  objects: (d) => records(d).map((r) => r.id),
  references: () => [],
  assetReferences: (d) =>
    d.labels
      .filter((l) => l.asset_id)
      .map((l) => ({
        object_type: 'label',
        object_id: l.id,
        asset_id: l.asset_id,
        available_until: l.print_until
      }))
};
