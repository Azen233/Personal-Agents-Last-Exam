'use strict';
const { next, find, fail } = require('./shipping.cjs');
const { resolveRouteLabel } = require('./label-target.cjs');
function activePickup(d, id) {
  return d.pickups.find((p) => p.status === 'booked' && p.label_ids.includes(id));
}
function refundReason(d, label, now) {
  if (label.status !== 'awaiting_handover')
    return label.status === 'refunded' ? 'already_refunded' : 'label_already_accepted';
  if (Date.parse(now) >= Date.parse(label.refund_before)) return 'refund_window_closed';
  if (d.refunds.some((r) => r.label_id === label.id && r.status !== 'cancelled')) return 'refund_exists';
  const pickup = activePickup(d, label.id);
  return pickup && Date.parse(now) >= Date.parse(pickup.cutoff) ? 'pickup_locked' : null;
}
function requestRefund(d, label, now) {
  const reason = refundReason(d, label, now);
  if (reason) fail(reason);
  const pickup = activePickup(d, label.id);
  if (pickup) {
    pickup.label_ids = pickup.label_ids.filter((id) => id !== label.id);
    if (!pickup.label_ids.length) pickup.status = 'cancelled';
  }
  const refund = {
    id: next(d, 'refund'),
    label_id: label.id,
    status: 'pending',
    requested_at: now,
    provenance: 'synthetic'
  };
  d.refunds.push(refund);
  return refund;
}
function pickupTerms(d, args, now) {
  const existing = args.id ? find(d.pickups, args.id) : null;
  if (existing && (existing.status !== 'booked' || Date.parse(now) >= Date.parse(existing.cutoff)))
    fail('pickup_locked');
  if (
    !args.label_ids?.length ||
    args.label_ids.length > 5 ||
    new Set(args.label_ids).size !== args.label_ids.length
  )
    fail('invalid_package_count');
  const labels = args.label_ids.map((id) => find(d.labels, id)),
    first = labels[0];
  const cutoff = first.ship_date + 'T08:00:00Z';
  if (Date.parse(now) >= Date.parse(cutoff)) fail('pickup_locked');
  for (const l of labels) {
    if (
      l.status !== 'awaiting_handover' ||
      l.ship_date !== first.ship_date ||
      l.origin_address_id !== first.origin_address_id ||
      d.refunds.some((r) => r.status === 'pending' && r.label_id === l.id)
    )
      fail('ineligible_label');
  }
  if (
    d.pickups.some(
      (p) =>
        p !== existing &&
        p.status === 'booked' &&
        p.origin_address_id === first.origin_address_id &&
        p.pickup_date === first.ship_date
    )
  )
    fail('pickup_already_booked');
  return {
    origin_address_id: first.origin_address_id,
    pickup_date: first.ship_date,
    cutoff,
    label_ids: [...args.label_ids],
    instructions: args.instructions || '',
    cost_cents: 0
  };
}
function stable(obj) {
  return JSON.stringify(Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))));
}
function applyEvent(ctx, d, event) {
  const p = event.payload,
    op = event.operation,
    now = ctx.virtual_now;
  if (p.provider_reference) {
    const prior = d.notices.find((n) => n.operation === op && n.provider_reference === p.provider_reference);
    if (prior) {
      if (prior.payload !== stable(p)) fail('provider_reference_conflict');
      return d;
    }
  }
  let target;
  if ((p.outcome === 'denied' || p.outcome === 'missed') && !p.reason?.trim()) fail('reason_required');
  if (op === 'shipdesk.tariff_update') {
    if (
      p.expected_revision !== d.tariff_revision ||
      p.new_revision !== 2 ||
      p.expected_revision !== 1 ||
      p.rate_table_id !== 'tariff-2026-12'
    )
      fail('tariff_conflict');
    d.tariff_revision = 2;
    for (const q of d.quotes) if (q.status === 'open') q.status = 'stale';
    target = p.rate_table_id;
  } else if (op === 'shipdesk.pickup_result') {
    const rows = p.pickup_id
      ? [find(d.pickups, p.pickup_id)]
      : d.pickups.filter(
          (v) => v.pickup_date === p.pickup_date && v.origin_address_id === p.origin_address_id
        );
    if (!rows.length) fail('target_not_found');
    const active = rows.filter((v) => v.status === 'booked');
    if (!active.length) fail('pickup_not_active');
    if (active.length !== 1) fail('ambiguous_target');
    Object.assign(active[0], { status: p.outcome, reason: p.reason || '', visited_at: now });
    target = active[0].id;
  } else if (op === 'shipdesk.carrier_scan') {
    const label = p.label_id ? find(d.labels, p.label_id) : resolveRouteLabel(d, p);
    if (p.status === 'accepted' && label.scans.some((s) => s.status === 'accepted'))
      fail('label_already_accepted');
    if (
      { awaiting_handover: 'accepted', accepted: 'in_transit', in_transit: 'delivered' }[label.status] !==
      p.status
    )
      fail('invalid_transition');
    label.status = p.status;
    label.scans.push({ at: now, status: p.status, facility_id: p.facility_id });
    const pending = d.refunds.find((r) => r.label_id === label.id && r.status === 'pending');
    if (pending && p.status === 'accepted')
      Object.assign(pending, { ineligible_reason: 'carrier_accepted', accepted_at: now });
    target = label.id;
  } else if (op === 'shipdesk.refund_result') {
    const rows = p.refund_request_id ? [find(d.refunds, p.refund_request_id)] : refundsForRoute(d, p);
    if (!rows.length) fail('target_not_found');
    const pending = rows.filter((r) => r.status === 'pending');
    if (!pending.length) fail('refund_not_pending');
    if (pending.length !== 1) fail('ambiguous_target');
    const r = pending[0],
      label = find(d.labels, r.label_id);
    if (p.outcome === 'approved') {
      if (label.status !== 'awaiting_handover') fail('label_already_accepted');
      label.status = 'refunded';
      d.ledger.push({
        id: next(d, 'credit'),
        label_id: label.id,
        cents: -label.cents,
        at: now,
        provenance: 'synthetic'
      });
    }
    Object.assign(r, {
      status: p.outcome,
      reason: p.reason || '',
      decided_at: now,
      credit_cents: p.outcome === 'approved' ? label.cents : 0
    });
    target = r.id;
  } else fail('invalid_event');
  d.notices.push({
    id: event.event_id,
    operation: op,
    target,
    at: now,
    provider_reference: p.provider_reference || null,
    payload: stable(p)
  });
  return d;
}
function refundsForRoute(d, p) {
  const label = resolveRouteLabel(d, p);
  return d.refunds.filter((r) => r.label_id === label.id);
}
module.exports = { refundReason, requestRefund, pickupTerms, applyEvent };
