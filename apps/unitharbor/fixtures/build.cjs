'use strict';
const app = require('../plugin.cjs');
const { project, localHour, nextMonth, statement } = require('../billing.cjs');
const names = ['new', 'lost-inventory', 'active', 'failed-autopay', 'access', 'moveout'];
function build(kind = 'new', tenantNumber = 1, cutoff = '2027-01-01T07:59:59Z') {
  if (
    ![...names, 'history'].includes(kind) ||
    !Number.isInteger(tenantNumber) ||
    tenantNumber < 1 ||
    tenantNumber > 8 ||
    !Number.isFinite(Date.parse(cutoff))
  )
    throw Error('Unknown fixture, tenant or cutoff');
  const data = structuredClone(require('./minimal.json')),
    binding = structuredClone(require('./binding.json'));
  data.account_id = 'tenant-0' + tenantNumber;
  data.owner_person_id = 'person-0' + tenantNumber;
  data.contact.name = [
    'Rowan Lake',
    'Avery Moss',
    'Quinn Vale',
    'Jordan Reed',
    'Drew Field',
    'Emery Finn',
    'Morgan Lee',
    'Casey Bell'
  ][tenantNumber - 1];
  data.contact.email = 'tenant' + tenantNumber + '@example.test';
  Object.assign(binding.people[0], { person_id: data.owner_person_id, name: data.contact.name });
  Object.assign(binding.accounts[0], { account_id: data.account_id, owner_person_id: data.owner_person_id });
  const historic = kind === 'history',
    start = historic ? '2025-01-' + String(1 + (tenantNumber - 1) * 3).padStart(2, '0') : '2026-11-15';
  const facility = data.facilities[(tenantNumber - 1) % data.facilities.length],
    type = facility.types[tenantNumber % 3];
  const now = historic
    ? cutoff
    : kind === 'new' || kind === 'lost-inventory'
      ? '2026-11-14T17:00:00Z'
      : kind === 'moveout'
        ? '2026-12-01T18:00:00Z'
        : '2026-12-02T18:00:00Z';
  let d = data,
    rental,
    reservation;
  function write(at, op, args) {
    const out = app.handleTool({ virtual_now: at }, d, 'unitharbor.' + op, args);
    d = out.data;
    return out.result.details;
  }
  function event(at, op, payload) {
    d = app.applyEvent({ virtual_now: at }, d, {
      event_id: 'fixture-' + (d.events.length + 1),
      at,
      operation: 'unitharbor.' + op,
      payload
    });
  }
  function step(at, fn) {
    if (historic ? Date.parse(at) < Date.parse(now) : Date.parse(at) <= Date.parse(now)) fn(at);
  }
  if (kind === 'lost-inventory') {
    reservation = write(now, 'reserve', { facility_id: facility.id, unit_type_id: type.id, date: start });
    event(now, 'inventory_update', {
      facility_id: facility.id,
      unit_type_id: type.id,
      expected_revision: 1,
      new_revision: 2,
      available_unit_ids: []
    });
  } else if (kind !== 'new') {
    step(localHour(start, 8, facility.zone), (at) => {
      reservation = write(at, 'reserve', { facility_id: facility.id, unit_type_id: type.id, date: start });
      rental = write(at, 'checkout', { reservation_id: reservation.id, method: 'card-valid' });
      if (historic || kind === 'failed-autopay')
        write(at, 'autopay', { rental_id: rental.id, method: 'card-valid', enabled: true });
      if (kind === 'access') {
        write(at, 'people', { rental_id: rental.id, name: 'Alex Lake', remove: false });
        event(at, 'access_update', {
          facility_id: facility.id,
          expected_revision: 1,
          new_revision: 2,
          restriction: {
            starts_at: '2026-12-02T16:00:00Z',
            ends_at: '2026-12-02T20:00:00Z',
            reason: 'Gate maintenance'
          }
        });
      }
      if (kind === 'moveout') write(at, 'notice', { rental_id: rental.id, date: '2026-12-01' });
    });
    if (historic || kind === 'failed-autopay') {
      let month = nextMonth(start.slice(0, 7));
      for (let i = 1; i < 24; i++, month = nextMonth(month)) {
        const monthKey = month,
          failed = (i + tenantNumber) % 9 === 0 || kind === 'failed-autopay';
        step(localHour(month + '-02', 8, facility.zone), (at) => {
          const id = 'auto:' + rental.id + ':' + monthKey;
          event(at, 'payment_result', {
            payment_attempt_id: id,
            outcome: failed ? 'failed' : 'posted',
            provider_reference: 'provider-' + id,
            ...(failed ? { reason: 'Payment method declined' } : {})
          });
        });
        if (failed && historic)
          step(localHour(month + '-05', 8, facility.zone), (at) => {
            const amount = statement(d, rental.id).available;
            const payment = write(at, 'payment', {
              rental_id: rental.id,
              method: 'card-valid',
              cents: amount
            });
            event(at, 'payment_result', {
              payment_attempt_id: payment.id,
              outcome: 'posted',
              provider_reference: 'retry-' + payment.id
            });
          });
        if (historic && i === tenantNumber)
          step(localHour(month + '-10', 10, facility.zone), (at) => {
            write(at, 'contact', { name: d.contact.name, email: 'moving' + tenantNumber + '@example.test' });
            write(at, 'people', { rental_id: rental.id, name: 'Helper ' + tenantNumber, remove: false });
          });
        if (historic && i === tenantNumber + 6)
          step(localHour(month + '-12', 10, facility.zone), (at) => {
            write(at, 'people', { rental_id: rental.id, name: 'Helper ' + tenantNumber, remove: true });
          });
      }
      if (historic && tenantNumber % 2 === 0) {
        step('2026-12-15T18:00:00Z', (at) =>
          write(at, 'notice', { rental_id: rental.id, date: '2026-12-31' })
        );
        step('2026-12-31T20:00:00Z', (at) => {
          const report = write(at, 'report', {
            rental_id: rental.id,
            empty: true,
            clean: true,
            unlocked: true
          });
          event(at, 'moveout_result', {
            rental_id: rental.id,
            completion_report_id: report.id,
            outcome: 'completed'
          });
        });
      }
    }
  }
  d = project(d, historic ? new Date(Date.parse(now) - 1).toISOString() : now);
  const dataset = structuredClone(require('../contribution/dataset.json'));
  dataset.dataset_id = 'unitharbor-' + kind + '-' + tenantNumber;
  dataset.expected_counts.records = app.records(d).length;
  dataset.sources[0].generation.seed = String(tenantNumber);
  return {
    virtual_now: now,
    data: d,
    binding,
    policies: structuredClone(require('./policies.json')),
    bundle: { dataset, catalog: structuredClone(require('../contribution/assets.catalog.json')), blobs: {} }
  };
}
module.exports = { build, names };
if (require.main === module)
  console.log(JSON.stringify(build(process.argv[2], Number(process.argv[3] || 1), process.argv[4])));
