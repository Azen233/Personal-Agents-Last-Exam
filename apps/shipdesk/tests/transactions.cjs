'use strict';
const assert = require('node:assert/strict');
const { session, parcel } = require('./support.cjs');
const { build } = require('../fixtures/build.cjs');
async function main() {
  const s = await session('transactions');
  try {
    const d = s.success(await s.write('draft_save', { parcel }));
    const q = s.success(await s.write('quote', { id: d.id }));
    const other = s.success(await s.write('quote', { id: d.id }));
    const version = (await s.snap()).version,
      args = { id: q.id, service: 'priority', expected_version: version, request_id: 'buy-once' };
    const results = await Promise.all([
      s.agent.call('shipdesk.purchase', args),
      s.agent.call('shipdesk.purchase', { ...args, request_id: 'other-purchase' })
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), ['committed', 'stale_version']);
    const winner = results[0].status === 'committed' ? args : { ...args, request_id: 'other-purchase' };
    const replay = await s.agent.call('shipdesk.purchase', winner);
    assert.equal(replay.duplicate, true);
    assert.equal(
      (await s.agent.call('shipdesk.purchase', { ...winner, service: 'express' })).status,
      'idempotency_conflict'
    );
    const original = s.success(await s.write('purchase', { id: q.id, service: 'priority' }));
    assert.equal((await s.write('purchase', { id: other.id, service: 'priority' })).status, 'quote_already_used');
    assert.equal((await s.write('quote', { id: d.id })).status, 'quote_already_used');
    let snap = (await s.snap()).snapshot;
    assert.equal(snap.data.labels.length, 1);
    assert.equal(snap.data.ledger.length, 1);
    const uri = 'pale://' + s.run + '/shipdesk/assets/' + original.asset_id;
    const fixture = build('awaiting-handover', 2),
      damaged = structuredClone(fixture);
    const id = damaged.data.labels[0].asset_id;
    damaged.bundle.blobs[id] = 'QUJDRA==';
    assert.equal(
      (await s.admin('load_seed', { ...damaged, request_id: 'damaged' })).status,
      'invalid_bundle'
    );
    assert.deepEqual((await s.snap()).snapshot.data, snap.data);
    s.success(await s.admin('load_seed', { ...fixture, request_id: 'other-account' }), 'ready');
    assert.ok((await s.agent.request('resources/read', { uri })).error);
    const current = await s.read('pdf', { id: fixture.data.labels[0].id });
    assert.equal(current.details.sha256, fixture.data.labels[0].pdf_hash);
    console.log(
      JSON.stringify({
        passed: true,
        checks: [
          'concurrent quote purchase',
          'distinct quote for same draft rejected',
          'exact retry',
          'changed request payload rejected',
          'second request cannot double-charge',
          'corrupt seed rolls back',
          'same-run previous account PDF denied'
        ]
      })
    );
  } finally {
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
