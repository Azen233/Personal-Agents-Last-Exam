'use strict';
const assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const { build, names } = require('../fixtures/build.cjs');
const { session } = require('./support.cjs');
async function main() {
  const s = await session('history');
  let nonce = 0;
  const monthly = {},
    monthlyRecords = {},
    senders = [],
    smoke = [];
  async function load(args) {
    s.success(await s.admin('load_seed', { ...args, request_id: 'load-' + ++nonce }), 'ready');
    return (await s.snap()).snapshot;
  }
  try {
    for (const name of names) {
      const snapshot = await load(build(name));
      const d = (await s.read('dashboard')).details;
      if (name === 'read-only')
        assert.equal((await s.write('draft_delete', { id: 'draft-1' })).status, 'permission_denied');
      if (name === 'missed-pickup') assert.equal(d.pickups[0].status, 'missed');
      if (name === 'incomplete-address')
        assert.equal((await s.write('quote', { id: d.drafts[0].id })).status, 'missing_apartment');
      if (name === 'refund-race') assert.equal(d.refunds[0].status, 'pending');
      smoke.push({
        name,
        labels: d.labels.length,
        assets: snapshot.resources.bundle.catalog.assets.length
      });
    }
    for (let sender = 1; sender <= 6; sender++) {
      const fixture = build('history', sender);
      const snapshot = await load(fixture),
        d = (await s.read('dashboard')).details;
      assert.ok(d.labels.length > 0);
      const records = require('../plugin.cjs').records(snapshot.data);
      for (const r of records) {
        const at =
          r.created_at || r.purchased_at || r.at || r.requested_at || r.visited_at || r.pickup_date;
        const month = at.slice(0, 7);
        monthlyRecords[month] = (monthlyRecords[month] || 0) + 1;
      }
      for (const l of d.labels) {
        const month = l.purchased_at.slice(0, 7);
        monthly[month] = (monthly[month] || 0) + 1;
        assert.equal(d.ledger.find((r) => r.label_id === l.id).cents, l.cents);
        if (l.printable) {
          const pdf = (await s.read('pdf', { id: l.id })).details;
          assert.equal(pdf.sha256, l.pdf_hash);
        } else assert.equal((await s.read('pdf', { id: l.id })).status, 'print_window_closed');
      }
      senders.push({
        account: d.account_id,
        records: snapshot.resources.quality.counts.records,
        assets: snapshot.resources.quality.counts.assets,
        data_sha256: crypto.createHash('sha256').update(JSON.stringify(snapshot.data)).digest('hex')
      });
    }
    assert.equal(Object.keys(monthly).length, 24);
    const total = senders.reduce((n, r) => n + r.records, 0);
    assert.ok(total >= 400 && total <= 650);
    const partial = await load(build('history', 2, '2025-07-01T00:00:00Z'));
    assert.deepEqual(
      partial.data.labels.map((l) => l.tracking_id),
      build('history', 2)
        .data.labels.filter((l) => l.purchased_at < partial.virtual_now)
        .map((l) => l.tracking_id)
    );
    assert.ok(new Set(Object.values(monthly)).size > 1);
    assert.ok(partial.data.labels.every((l) => l.purchased_at < partial.virtual_now));
    console.log(
      JSON.stringify(
        {
          passed: true,
          provenance: 'synthetic',
          monthly_purchases: monthly,
          monthly_records: monthlyRecords,
          total,
          senders,
          smoke,
          partial_cutoff_labels: partial.data.labels.length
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
