'use strict';
require('../label-target.test.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { handleTool, applyEvent } = require('../plugin.cjs');
const seed = require('../fixtures/minimal.json');
const parcel = {
  origin: { catalog_address_id: 'addr-home' },
  destination: { saved_address_id: 'saved-family' },
  package_type: 'box',
  weight_g: 500,
  length_cm: 20,
  width_cm: 15,
  height_cm: 10,
  ship_date: '2026-11-28',
  normalization_accepted: true
};
const route = {
  origin_address_id: 'addr-home',
  destination_address_id: 'addr-family',
  ship_date: parcel.ship_date
};
function desk() {
  const data = structuredClone(seed),
    blobs = new Map();
  const ctx = {
    virtual_now: '2026-11-27T12:00:00Z',
    assets: {
      add({ object_id, files }) {
        blobs.set(object_id, files[0]);
        return [object_id];
      },
      read(id) {
        return blobs.get(id);
      }
    }
  };
  const call = (name, args = {}) => handleTool(ctx, data, 'shipdesk.' + name, args).result.details;
  function quote() {
    return call('quote', { id: call('draft_save', { parcel }).id });
  }
  function buy() {
    return call('purchase', { id: quote().id, service: 'ground' });
  }
  function event(operation, payload) {
    return applyEvent(ctx, data, {
      operation: 'shipdesk.' + operation,
      payload,
      event_id: 'event-' + (data.notices.length + 1)
    });
  }
  return { data, ctx, call, event, quote, buy };
}
test('quotes, failed payments, stale terms, purchase replay, reprint and cutoffs', () => {
  const { ctx, data, call, quote, event } = desk();
  const q = quote();
  assert.equal(q.options.length, 3);
  assert.equal(q.options[0].cents, 1200);
  data.payment = 'declined';
  assert.throws(() => call('purchase', { id: q.id, service: 'ground' }), { code: 'payment_declined' });
  assert.equal(data.ledger.length, 0);
  data.payment = 'valid';
  const l = call('purchase', { id: q.id, service: 'ground' });
  assert.equal(call('purchase', { id: q.id, service: 'ground' }).id, l.id);
  assert.equal(data.ledger.length, 1);
  const file = call('pdf', { id: l.id });
  assert.equal(file.sha256, l.pdf_hash);
  const content = Buffer.from(file.base64, 'base64').toString('ascii');
  assert.ok(content.startsWith('%PDF-1.4'));
  assert.ok(content.includes('NOT VALID FOR POSTAGE'));
  assert.match(l.tracking_id, /^SD-[0-9A-F]{12}$/);
  assert.ok(content.includes('Tracking: ' + l.tracking_id));
  assert.doesNotMatch(content, /simulat|label-\d+/i);
  assert.match(content, /GROUND   Ship date Nov 28, 2026/);
  const january = require('../shipping.cjs').makePdf({ ...l, service: 'priority', ship_date: '2027-01-05' });
  assert.match(Buffer.from(january.base64, 'base64').toString('ascii'), /PRIORITY   Ship date Jan 5, 2027/);
  assert.doesNotMatch(content, /2026-11-28|\bre f\b|\/Image\b/);
  assert.equal(file.filename, l.tracking_id + '.pdf');
  assert.deepEqual(call('pdf', { id: l.id }), file);
  const copy = call('ship_again', { id: l.id });
  assert.ok(data.drafts.includes(copy));
  const open = quote();
  event('tariff_update', require('../examples/scenario.json').payload);
  assert.equal(q.status, 'purchased');
  assert.equal(open.status, 'stale');
  ctx.virtual_now = '2026-11-28T18:00:01Z';
  assert.throws(() => call('pdf', { id: l.id }), { code: 'print_window_closed' });
});
test('expired checkout identifies only the original draft and never charges for an expired quote', () => {
  const { ctx, data, call, quote } = desk();
  const original = quote();
  const checkout = () => call('dashboard', { view: 'buy', quote_id: original.id });
  ctx.virtual_now = new Date(Date.parse(original.expires_at) - 1).toISOString();
  assert.equal(checkout().quotes[0].id, original.id);
  assert.equal(checkout().expired_quote, undefined);
  for (let i = 0; i < 8; i++) call('draft_save', { parcel });
  ctx.virtual_now = original.expires_at;
  assert.equal(checkout().quotes.length, 0);
  assert.deepEqual(checkout().expired_quote, { draft_id: original.draft_id, offset: 8, handover_closed: false });
  assert.throws(() => call('purchase', { id: original.id, service: 'ground' }), { code: 'quote_unavailable' });
  assert.equal(data.ledger.length, 0);
  const fresh = call('quote', { id: checkout().expired_quote.draft_id });
  assert.equal(fresh.draft_id, original.draft_id);
  assert.notEqual(fresh.id, original.id);
  assert.equal(call('dashboard', { view: 'buy', quote_id: 'unknown' }).expired_quote, undefined);
  assert.equal(data.ledger.length, 0);
  ctx.virtual_now = original.options[0].handover_at;
  assert.equal(checkout().expired_quote.handover_closed, true);
  call('draft_delete', { id: original.draft_id });
  assert.equal(checkout().expired_quote, undefined);
});
test('field errors and draft edits invalidate quotes', () => {
  const { call, quote } = desk();
  const q = quote();
  const changed = { ...parcel, destination: { catalog_address_id: 'addr-incomplete' } };
  call('draft_save', { id: q.draft_id, parcel: changed });
  assert.equal(q.status, 'stale');
  assert.throws(() => call('quote', { id: q.draft_id }), { code: 'missing_apartment' });
  for (const [changes, code] of [
    [{ length_cm: 101 }, 'invalid_dimensions'],
    [{ weight_g: 30001 }, 'invalid_weight'],
    [{ normalization_accepted: false }, 'address_confirmation_required']
  ]) {
    const d = call('draft_save', { parcel: { ...parcel, ...changes } });
    assert.throws(() => call('quote', { id: d.id }), { code });
  }
});
test('prewritten visit, scan and credit select two run-created purchases', () => {
  const { data, call, event, buy } = desk();
  const first = buy(),
    second = buy();
  const booking = call('pickup_book', { label_ids: [first.id] });
  call('refund_request', { id: second.id });
  assert.throws(() => event('carrier_scan', { ...route, status: 'accepted' }), { code: 'ambiguous_target' });
  assert.throws(() => event('carrier_scan', { ...route, destination_address_id: 'elsewhere' }), {
    code: 'target_not_found'
  });
  event('pickup_result', {
    origin_address_id: route.origin_address_id,
    pickup_date: route.ship_date,
    outcome: 'completed'
  });
  assert.equal(booking.status, 'completed');
  assert.equal(first.status, 'awaiting_handover');
  event('carrier_scan', { ...route, select: 'earliest', status: 'accepted', facility_id: 'depot' });
  const decision = { ...route, select: 'latest', outcome: 'approved', provider_reference: 'decision-01' };
  event('refund_result', decision);
  event('refund_result', decision);
  assert.equal(first.status, 'accepted');
  assert.equal(second.status, 'refunded');
  assert.equal(call('labels.get', { id: second.id }).refund_requested_at, undefined);
  assert.equal(data.ledger.length, 3);
  assert.equal(data.ledger.at(-1).cents, -second.cents);
  assert.throws(() => event('refund_result', { ...decision, outcome: 'denied' }), {
    code: 'provider_reference_conflict'
  });
});
test('acceptance during review is visible and cannot credit postage', () => {
  const { data, call, event, buy } = desk();
  const l = buy(),
    r = call('refund_request', { id: l.id });
  event('carrier_scan', { ...route, select: 'latest', status: 'accepted', facility_id: 'depot' });
  assert.equal(r.status, 'pending');
  assert.equal(r.ineligible_reason, 'carrier_accepted');
  assert.ok(r.accepted_at);
  const before = structuredClone(data);
  assert.throws(() => event('refund_result', { ...route, outcome: 'approved' }), {
    code: 'label_already_accepted'
  });
  assert.deepEqual(data, before);
  event('refund_result', { ...route, outcome: 'denied', reason: 'Package accepted' });
  assert.equal(r.credit_cents, 0);
  assert.equal(r.status, 'denied');
});
test('editable, missed and locked pickup preserve their charge', () => {
  const { ctx, data, call, event, buy } = desk();
  const l = buy(),
    book = () => call('pickup_book', { label_ids: [l.id] });
  const first = book();
  assert.throws(book, { code: 'pickup_already_booked' });
  call('pickup_book', { id: first.id, label_ids: [l.id], instructions: 'Side door' });
  call('pickup_cancel', { id: first.id });
  const second = book();
  event('pickup_result', { pickup_id: second.id, outcome: 'missed', reason: 'Absent' });
  assert.equal(l.status, 'awaiting_handover');
  const third = book(),
    r = call('refund_request', { id: l.id });
  assert.equal(third.status, 'cancelled');
  assert.ok(call('history').labels[0].refund_requested_at);
  call('refund_cancel', { id: r.id });
  assert.equal(call('history').labels[0].refund_requested_at, undefined);
  const fourth = book();
  ctx.virtual_now = '2026-11-28T08:00:00Z';
  assert.throws(() => call('refund_request', { id: l.id }), { code: 'pickup_locked' });
  assert.equal(fourth.status, 'booked');
  assert.equal(data.ledger.length, 1);
});
test('asset capacity fails before charging or writing bytes', () => {
  const { data, call, quote, buy } = desk();
  for (let i = 0; i < 64; i++) buy();
  const q = quote();
  assert.throws(() => call('purchase', { id: q.id, service: 'ground' }), { code: 'asset_capacity_exceeded' });
  assert.equal(data.labels.length, 64);
  assert.equal(data.ledger.length, 64);
});

test('handover at 18:00 overrides the 18:05 expiration and blocks purchase', () => {
  const { call, ctx, quote, data } = desk();
  ctx.virtual_now = '2026-11-28T17:50:00Z';
  const q = quote();
  const view = () => call('dashboard', { view: 'buy', quote_id: q.id });
  ctx.virtual_now = '2026-11-28T17:59:59.999Z';
  assert.equal(view().quotes.length, 1);
  ctx.virtual_now = q.options[0].handover_at;
  assert.ok(view().expired_quote.handover_closed);
  assert.throws(() => call('purchase', { id: q.id, service: 'ground' }), { code: 'invalid_ship_date' });
  assert.equal(data.ledger.length, 0);
});

test('purchased drafts reject edits and tariff changes keep a recovery path', () => {
  const { data, call, quote, event } = desk();
  const q = quote();
  const label = call('purchase', { id: q.id, service: 'ground' });
  const before = structuredClone(data.drafts);
  assert.throws(() => call('draft_save', { id: q.draft_id, parcel: { ...parcel, weight_g: 777 } }),
    { code: 'quote_already_used' });
  assert.deepEqual(data.drafts, before);
  const open = quote();
  event('tariff_update', require('../examples/scenario.json').payload);
  const review = id => call('dashboard', { view: 'buy', quote_id: id });
  assert.equal(review(q.id).purchased_label_id, label.id);
  const change = review(open.id).expired_quote;
  assert.equal(change.draft_id, open.draft_id);
  assert.equal(change.price_changed, true);
  assert.equal(review(open.id).quotes.length, 0);
  assert.equal(call('quote', { id: change.draft_id }).options[0].tariff_revision, 2);
  assert.equal(data.ledger.length, 1);
});
test('Express delivery rolls over both January holidays within price coverage', () => {
  const { call } = desk();
  function express(ship_date) {
    const d = call('draft_save', { parcel: { ...parcel, ship_date } });
    return call('quote', { id: d.id }).options.find(o => o.service === 'express');
  }
  assert.equal(express('2026-12-31').estimated_from, '2027-01-02');
  assert.equal(express('2027-01-17').estimated_from, '2027-01-19');
  assert.throws(() => express('2027-01-18'), { code: 'rate_date_unavailable' });
});
