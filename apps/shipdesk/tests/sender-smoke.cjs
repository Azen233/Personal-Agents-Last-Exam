'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { build } = require('../fixtures/build.cjs');
const { session } = require('./support.cjs');

async function trial(fixture) {
  const s = await session(fixture);
  const calls = [];
  try {
    s.success(await s.admin('load_seed', { ...build(fixture), request_id: 'seed' }), 'ready');
    if (fixture === 'refund-race') {
      const label = (await s.snap()).snapshot.data.labels[0];
      s.success(
        await s.event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: 'City depot' })
      );
    }
    const catalog = await s.agent.request('tools/list');
    calls.push({ method: 'tools/list', names: catalog.result.tools.map((t) => t.name) });
    if (fixture === 'awaiting-handover') {
      const args = { query: 'Morgan' };
      const result = await s.read('history', args);
      const label = result.details.labels[0];
      calls.push({
        tool: 'shipdesk.history',
        args,
        status: result.status,
        matches: result.details.labels.map((l) => l.tracking_id)
      });
      const file = await s.read('pdf', { id: label.id });
      const bytes = Buffer.from(file.details.base64, 'base64');
      const hash = createHash('sha256').update(bytes).digest('hex');
      assert.equal(hash, label.pdf_hash);
      calls.push({
        tool: 'shipdesk.pdf',
        args: { id: label.id },
        status: file.status,
        bytes: bytes.length,
        sha256: hash
      });
    }
    const result = await s.read('dashboard');
    const { labels, ledger, refunds } = result.details;
    assert.equal(labels.length, 1);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].cents, 1200);
    if (fixture === 'refund-race') {
      assert.equal(refunds[0].status, 'pending');
      assert.equal(refunds[0].ineligible_reason, 'carrier_accepted');
    }
    calls.push({
      tool: 'shipdesk.dashboard',
      args: {},
      status: result.status,
      labels: labels.length,
      ledger,
      refunds
    });
    return { fixture, calls };
  } finally {
    await s.close();
  }
}
(async () =>
  console.log(
    JSON.stringify(
      { sender_trials: [await trial('awaiting-handover'), await trial('refund-race')] },
      null,
      2
    )
  ))().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
