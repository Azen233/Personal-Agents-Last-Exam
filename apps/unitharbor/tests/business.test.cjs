'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { build } = require('../fixtures/build.cjs'),
  app = require('../plugin.cjs');
const { localHour, project, statement } = require('../billing.cjs');
function session(kind = 'new') {
  const seed = build(kind);
  let d = seed.data,
    now = seed.virtual_now;
  return {
    get data() {
      return d;
    },
    time(at) {
      now = at;
    },
    call(op, args = {}) {
      const out = app.handleTool({ virtual_now: now }, d, 'unitharbor.' + op, args);
      d = out.data;
      return out.result.details;
    },
    event(op, payload) {
      d = app.applyEvent({ virtual_now: now }, d, {
        event_id: 'test-' + d.events.length,
        at: now,
        operation: 'unitharbor.' + op,
        payload
      });
    }
  };
}
const choice = { facility_id: 'facility-01', unit_type_id: 'type-5x10-indoor', date: '2026-11-30' };
test('reservation, immutable quote, failed competing checkout and scheduled cancellation', () => {
  const s = session(),
    q = s.call('reserve', choice);
  assert.equal(q.terms.first, 12500);
  assert.equal(q.terms.credit, 12083);
  assert.equal(s.data.ledger.length, 0);
  assert.throws(() => s.call('checkout', { reservation_id: q.id, method: 'card-declined' }), {
    code: 'payment_declined'
  });
  assert.equal(s.data.reservations[0].status, 'open');
  const preview = s.call('preview_checkout', { reservation_id: q.id, method: 'card-valid' });
  assert.equal(s.data.rentals.length, 0);
  const r = s.call('checkout', { reservation_id: q.id, method: 'card-valid' });
  assert.equal(r.unit, preview.unit);
  assert.throws(() => s.call('checkout', { reservation_id: q.id, method: 'card-valid' }), {
    code: 'reservation_consumed'
  });
  s.call('cancel_rental', { rental_id: r.id });
  assert.equal(s.data.ledger.at(-1).cents, -16900);
  const lost = session('lost-inventory');
  assert.throws(
    () => lost.call('checkout', { reservation_id: lost.data.reservations[0].id, method: 'card-valid' }),
    { code: 'unit_type_sold_out' }
  );
  assert.equal(s.call('search', { query: 'ZZZ' }).facilities.length, 0);
});
test('DST, pure projections, stable AutoPay ID, failure and explicit retry', () => {
  assert.equal(localHour('2026-11-01', 0, 'America/Los_Angeles'), '2026-11-01T07:00:00.000Z');
  const s = session('active'),
    r = s.data.rentals[0],
    base = structuredClone(s.data);
  s.call('autopay', { rental_id: r.id, enabled: true, method: 'card-valid' });
  const start = structuredClone(s.data);
  s.time('2027-02-01T08:00:00Z');
  const a = s.call('account');
  assert.equal(s.data.ledger.length, base.ledger.length);
  assert.deepEqual(
    a.ledger,
    project(project(structuredClone(start), '2027-01-01T08:00:00Z'), '2027-02-01T08:00:00Z').ledger
  );
  const id = 'auto:' + r.id + ':2027-01';
  s.call('autopay', { rental_id: r.id, enabled: false, method: 'card-valid' });
  const payload = {
    payment_attempt_id: id,
    outcome: 'failed',
    provider_reference: 'declined',
    reason: 'Expired'
  };
  s.event('payment_result', payload);
  s.event('payment_result', payload);
  const balance = statement(s.data, r.id);
  assert.ok(balance.available > 0);
  const p = s.call('payment', { rental_id: r.id, method: 'card-valid', cents: balance.available });
  assert.throws(() => s.call('payment', { rental_id: r.id, method: 'card-valid', cents: 1 }), {
    code: 'amount_unavailable'
  });
  s.event('payment_result', { payment_attempt_id: p.id, outcome: 'posted', provider_reference: 'retry' });
});
test('contact, authorized people, facility hours and operator restrictions', () => {
  const s = session('access'),
    r = s.data.rentals[0];
  s.call('contact', { name: 'New Name', email: 'new@example.test' });
  assert.notEqual(s.data.contact.name, r.agreement.tenant);
  s.call('people', { rental_id: r.id, name: 'Alex Lake', remove: true });
  assert.throws(() => s.call('gate', { rental_id: r.id }), { code: 'access_restricted' });
  s.time('2026-12-02T22:00:00Z');
  assert.match(s.call('gate', { rental_id: r.id }).result, /acknowledged/);
  s.time('2026-12-03T10:00:00Z');
  assert.throws(() => s.call('gate', { rental_id: r.id }), { code: 'outside_access_hours' });
});
test('report rejection, operator completion and retained balance across rent date', () => {
  const s = session('moveout'),
    id = s.data.rentals[0].id;
  const report = () => s.call('report', { rental_id: id, empty: true, clean: true, unlocked: true });
  const r = report();
  s.event('moveout_result', {
    rental_id: id,
    completion_report_id: r.id,
    outcome: 'not_complete',
    reason: 'Lock attached'
  });
  assert.equal(s.data.rentals[0].status, 'active');
  const b = report();
  s.event('moveout_result', { rental_id: id, completion_report_id: b.id, outcome: 'completed' });
  s.time('2027-02-01T23:00:00Z');
  const d = s.call('account');
  assert.equal(d.rentals[0].status, 'closed');
  assert.ok(d.statements[id].balance > 0);
  assert.equal(d.ledger.filter((c) => c.kind === 'monthly_rent').length, 1);
});

test('advertised offers apply to four rental months and include the published fee', () => {
  const s = session('active');
  s.time('2027-03-02T08:00:00Z');
  const charges = s.call('account').ledger.filter((row) => row.kind === 'monthly_rent');
  assert.deepEqual(
    charges.map((row) => row.cents),
    [12500, 12500, 12500, 17900]
  );
  const free = session().call('estimate', {
    ...choice,
    facility_id: 'facility-04',
    unit_type_id: 'offer-04-01'
  });
  assert.equal(free.lock, 0);
  assert.equal(free.setup, 2900);
  assert.equal(free.total, 4200);
});
