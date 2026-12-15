'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { Client } = require('../../../runtime/client.cjs');
const { build, names } = require('../fixtures/build.cjs');
const { localDate } = require('../billing.cjs');
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unitharbor-')),
    registry = path.resolve(__dirname, '../registry.json');
  const infra = new Client('unitharbor', 'infra', 'integration', dir, 'fixture-driver', {
    registry,
    initialProfile: 'sandbox'
  });
  const agent = new Client('unitharbor', 'agent', 'integration', dir, 'tenant', { registry });
  let seq = 0;
  const snapshot = () => infra.call('env.snapshot');
  async function admin(name, args = {}) {
    return infra.call('env.' + name, {
      ...args,
      expected_version: (await snapshot()).version,
      ...(['advance_time', 'load_seed'].includes(name) ? { request_id: 'driver-' + ++seq } : {})
    });
  }
  const load = async (bundle) => assert.equal((await admin('load_seed', bundle)).status, 'ready');
  const monthly = {},
    dates = new Set(),
    identities = new Set(),
    seeds = [];
  let total = 0;
  try {
    await infra.initialize();
    await snapshot();
    await agent.initialize();
    for (const name of names) await load(build(name));
    for (let tenant = 1; tenant <= 8; tenant++) {
      const fixture = build('history', tenant);
      await load(fixture);
      const d = (await agent.call('unitharbor.account', {})).details;
      assert.equal(d.account_id, fixture.data.account_id);
      let count = 0;
      const seedDates = new Set();
      for (const table of ['reservations', 'rentals', 'ledger', 'payments', 'reports', 'changes', 'events']) {
        for (const row of d[table]) {
          const key = [d.account_id, table, row.id].join('/');
          assert.ok(!identities.has(key));
          identities.add(key);
          const date = localDate(row.decided_at || row.closed_at || row.at);
          assert.ok(date >= '2025-01-01' && date <= '2026-12-31', date);
          seedDates.add(date);
          dates.add(date);
          const month = date.slice(0, 7);
          monthly[month] = (monthly[month] || 0) + 1;
          count++;
        }
      }
      total += count;
      seeds.push({
        account: d.account_id,
        count,
        distinct_dates: seedDates.size,
        sha256: crypto.createHash('sha256').update(JSON.stringify(fixture.data)).digest('hex')
      });
    }
    assert.ok(total >= 500 && total <= 800);
    assert.equal(Object.keys(monthly).length, 24);
    const partial = build('history', 1, '2025-02-02T16:00:00Z');
    await load(partial);
    const partialAccount = (await agent.call('unitharbor.account', {})).details;
    assert.equal(partialAccount.payments.find((p) => p.id === 'auto:rental-2:2025-02').status, 'submitted');
    const base = build('new');
    await load(base);
    for (let pass = 0; pass < 2; pass++) {
      const version = (await snapshot()).version,
        choice = { facility_id: 'facility-01', unit_type_id: 'type-5x10-indoor', date: '2026-11-15' };
      const args = { ...choice, expected_version: version, request_id: 'reserve-' + pass };
      const res = await agent.call('unitharbor.reserve', args);
      assert.equal(res.status, 'committed');
      assert.equal((await agent.call('unitharbor.reserve', args)).duplicate, true);
      const checkout = {
        reservation_id: res.details.id,
        method: 'card-valid',
        expected_version: res.version
      };
      const results = await Promise.all(
        ['a', 'b'].map((id) => agent.call('unitharbor.checkout', { ...checkout, request_id: id + pass }))
      );
      assert.deepEqual(results.map((r) => r.status).sort(), ['committed', 'stale_version']);
      assert.equal((await snapshot()).snapshot.data.rentals.length, 1);
      assert.equal((await admin('reset')).status, 'ready');
      assert.deepEqual((await snapshot()).snapshot.data, base.data);
    }
    const auto = build('active');
    await load(auto);
    const r = auto.data.rentals[0];
    assert.equal(
      (
        await agent.call('unitharbor.autopay', {
          rental_id: r.id,
          method: 'card-valid',
          enabled: true,
          expected_version: (await snapshot()).version,
          request_id: 'enable'
        })
      ).status,
      'committed'
    );
    assert.equal((await admin('advance_time', { virtual_now: '2027-01-01T08:00:00Z' })).status, 'committed');
    const id = 'auto:' + r.id + ':2027-01';
    assert.ok(!(await snapshot()).snapshot.data.payments.some((p) => p.id === id));
    assert.ok((await agent.call('unitharbor.account', {})).details.payments.some((p) => p.id === id));
    const event = {
      event_id: 'prewritten',
      operation: 'unitharbor.payment_result',
      at: '2027-01-01T08:00:00Z',
      payload: { payment_attempt_id: id, outcome: 'posted', provider_reference: 'jan-payment' }
    };
    assert.equal((await admin('apply_event', { event })).status, 'committed');
    assert.equal((await snapshot()).snapshot.data.payments.find((p) => p.id === id).status, 'posted');
    console.log(
      JSON.stringify(
        {
          passed: true,
          provenance: 'Synthetic private events only. The shared public catalogue is counted once in the separate data audit.',
          timezone: 'America/Los_Angeles',
          total,
          distinct_dates: dates.size,
          earliest: [...dates].sort()[0],
          latest: [...dates].sort().at(-1),
          dates_without_records: 730 - dates.size,
          represented_dates: [...dates].sort(),
          monthly,
          seeds,
          smoke: names,
          reset_replays: 2
        },
        null,
        2
      )
    );
  } finally {
    await Promise.all([agent.close(), infra.close()]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
