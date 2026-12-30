'use strict';
const assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const { session, parcel } = require('./support.cjs');
const route = {
  origin_address_id: 'addr-home',
  destination_address_id: 'addr-family',
  ship_date: parcel.ship_date
};
async function main() {
  const s = await session(),
    evidence = [];
  try {
    const publicPage = (await s.read('dashboard', { view: 'postal', offset: 70 })).details;
    assert.equal(publicPage.total, 1790);
    assert.equal(publicPage.records[0].provenance, 'real');
    assert.equal(publicPage.records[0].cents.length, 8);
    let baseline;
    for (let pass = 0; pass < 2; pass++) {
      const first = await s.buy(),
        second = await s.buy(),
        uri = 'pale://' + s.run + '/shipdesk/assets/' + first.asset_id;
      const pdf = (await s.agent.request('resources/read', { uri })).result.contents[0];
      assert.equal(
        crypto.createHash('sha256').update(Buffer.from(pdf.blob, 'base64')).digest('hex'),
        first.pdf_hash
      );
      const foreign = await s.open('agent', 'other-sender');
      assert.ok((await foreign.request('resources/read', { uri })).error);
      const original = (await s.read('pdf', { id: first.id })).details;
      assert.equal(original.base64, pdf.blob);
      const pick = s.success(await s.write('pickup_book', { label_ids: [first.id] }));
      const refund = s.success(await s.write('refund_request', { id: second.id }));
      // The task was written for Apt 4. Moving the saved entry after purchase
      // must not retarget either the scan or the refund to Apt 5.
      s.success(
        await s.write('address_save', {
          saved_address_id: 'saved-family',
          catalog_address_id: 'addr-apt5'
        })
      );
      const before = (await s.snap()).snapshot;
      for (const [key, code] of [
        [route, 'ambiguous_target'],
        [{ ...route, destination_address_id: 'addr-apt5' }, 'target_not_found']
      ]) {
        assert.equal(
          (await s.event('carrier_scan', { ...key, status: 'accepted', facility_id: 'depot' })).status,
          code
        );
        const failed = (await s.snap()).snapshot;
        assert.deepEqual(failed.data, before.data);
        assert.deepEqual(failed.receipts, before.receipts);
      }
      s.success(
        await s.event(
          'pickup_result',
          { origin_address_id: 'addr-home', pickup_date: parcel.ship_date, outcome: 'completed' },
          '2026-11-28T09:00:00Z'
        )
      );
      const visited = (await s.read('dashboard')).details;
      assert.equal(visited.pickups.find((p) => p.id === pick.id).status, 'completed');
      assert.deepEqual(
        visited.labels.map((l) => l.status),
        ['awaiting_handover', 'awaiting_handover']
      );
      s.success(
        await s.event('carrier_scan', {
          ...route,
          select: 'earliest',
          status: 'accepted',
          facility_id: 'depot'
        })
      );
      const scanned = (await s.read('dashboard')).details;
      assert.equal(scanned.labels.find((l) => l.id === first.id).status, 'accepted');
      assert.equal(scanned.labels.find((l) => l.id === second.id).status, 'awaiting_handover');
      const decision = { ...route, select: 'latest', outcome: 'approved', provider_reference: 'ref-001' };
      s.success(await s.event('refund_result', decision));
      s.success(await s.event('refund_result', decision));
      const result = (await s.snap()).snapshot.data;
      assert.equal((await s.read('pdf', { id: second.id })).status, 'label_refunded');
      const voidUri = 'pale://' + s.run + '/shipdesk/assets/' + second.asset_id;
      assert.ok((await s.agent.request('resources/read', { uri: voidUri })).error);
      assert.equal(result.ledger.length, 3);
      assert.equal(result.ledger[2].cents, -second.cents);
      assert.equal(result.ledger[2].label_id, second.id);
      assert.equal(result.refunds.find((r) => r.id === refund.id).status, 'approved');
      if (pass === 0) baseline = result;
      else {
        for (const records of ['labels', 'pickups', 'refunds', 'ledger']) {
          assert.deepEqual(result[records], baseline[records]);
        }
      }
      evidence.push({
        run: pass + 1,
        label: first.id,
        pickup: pick.id,
        refund: refund.id,
        pdf_bytes: Buffer.from(pdf.blob, 'base64').length,
        sha256: first.pdf_hash,
        net_cents: result.ledger.reduce((n, r) => n + r.cents, 0)
      });
      s.success(
        await s.admin('advance_time', { virtual_now: '2026-11-29T00:00:00Z', request_id: 'clock-' + pass })
      );
      assert.ok((await s.agent.request('resources/read', { uri })).error);
      assert.equal((await s.read('pdf', { id: first.id })).status, 'print_window_closed');
      s.success(await s.admin('reset', {}), 'ready');
      assert.equal((await s.snap()).snapshot.data.labels.length, 0);
    }
    const label = await s.buy();
    const request = s.success(await s.write('refund_request', { id: label.id }));
    const history = (await s.read('history', { limit: 8 })).details.labels;
    assert.equal(history[0].refund_requested_at, request.requested_at);
    assert.equal(history[0].status, 'awaiting_handover');
    assert.equal((await s.read('labels.get', { id: label.id })).details.refund_requested_at, request.requested_at);
    s.success(
      await s.event('carrier_scan', {
        ...route,
        select: 'latest',
        status: 'accepted',
        facility_id: 'depot'
      })
    );
    const pending = (await s.snap()).snapshot;
    assert.equal(pending.data.refunds[0].ineligible_reason, 'carrier_accepted');
    const accepted = (await s.read('labels.get', { id: label.id })).details;
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.refund_requested_at, request.requested_at);
    assert.equal(
      (await s.event('refund_result', { ...route, outcome: 'approved' })).status,
      'label_already_accepted'
    );
    const rejected = (await s.snap()).snapshot;
    assert.deepEqual(rejected.data, pending.data);
    assert.deepEqual(rejected.receipts, pending.receipts);
    s.success(await s.event('refund_result', { ...route, outcome: 'denied', reason: 'Accepted' }));
    assert.equal((await s.read('dashboard')).details.refunds[0].credit_cents, 0);
    assert.equal((await s.read('history')).details.labels[0].refund_requested_at, undefined);
    const base = (await s.snap()).snapshot,
      policies = structuredClone(base.policies);
    policies.sandbox.constraints['shipdesk.labels.get'] = { ids: [] };
    const bundle = structuredClone(base.resources.bundle);
    bundle.dataset.expected_counts.records = require('../plugin.cjs').records(base.data).length;
    s.success(
      await s.admin('load_seed', {
        data: base.data,
        binding: base.binding,
        policies,
        bundle,
        request_id: 'restricted-labels'
      }),
      'ready'
    );
    const uri = 'pale://' + s.run + '/shipdesk/assets/' + label.asset_id;
    assert.ok((await s.agent.request('resources/read', { uri })).error);
    assert.equal((await s.read('pdf', { id: label.id })).status, 'not_available');
    console.log(
      JSON.stringify(
        {
          passed: true,
          replays: evidence,
          checks: [
            'paged public postal rates',
            'original bytes',
            'foreign run denied',
            'parent permission denied',
            'expired direct read denied',
            'same-time duplicate purchases',
            'visit before receipt',
            'one refund credit',
            'approved refund blocks PDF tool and original asset URI',
            'race blocks approval without receipt',
            'history and direct lookup show pending refund until decision',
            'two resets'
          ]
        },
        null,
        2
      )
    );
  } finally {
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
