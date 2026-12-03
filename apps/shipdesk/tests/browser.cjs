'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { session, registry, runtime } = require('./support.cjs');
const { chromium } = require('playwright');
async function main() {
  const s = await session('browser'),
    shots = process.argv[2],
    errors = [];
  let host, browser;
  try {
    host = await require(path.join(runtime, 'web/server.cjs')).start({
      app: 'shipdesk',
      run: s.run,
      registry,
      stateDir: s.dir,
      profile: 'sandbox'
    });
    browser = await chromium.launch({
      headless: true,
      ...(process.env.SHIPDESK_BROWSER ? { executablePath: process.env.SHIPDESK_BROWSER } : {})
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(7000);
    page.on('pageerror', (e) => errors.push(e.message));
    const idle = () => page.locator('.app-shell[aria-busy="false"]').waitFor();
    async function click(name) {
      await idle();
      await page.getByRole('button', { name, exact: true }).click();
      await idle();
    }
    async function shot(n) {
      if (shots) {
        fs.mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: path.join(shots, n + '.png') });
      }
    }
    await page.goto(host.accessUrl);
    await idle();
    await page.getByLabel('I confirm the complete postal addresses').check();
    await click('Save draft');
    await shot('01-draft');
    const draft = (await s.snap()).snapshot.data.drafts[0].id;
    await click('Compare rates for ' + draft);
    await shot('02-quote');
    await click('Buy ground $5.95');
    const label = (await s.snap()).snapshot.data.labels[0];
    await page.reload();
    await idle();
    await click('Shipping history');
    await shot('03-history');
    const pending = page.waitForEvent('download');
    await click('Download ' + label.id);
    const download = await pending;
    const file = fs.readFileSync(await download.path());
    assert.equal(require('node:crypto').createHash('sha256').update(file).digest('hex'), label.pdf_hash);
    await click('Package pickup');
    await page.getByLabel(label.id, { exact: true }).check();
    await click('Preview pickup');
    await click('Confirm pickup');
    await shot('04-pickup');
    const pickup = (await s.snap()).snapshot.data.pickups[0];
    assert.equal(pickup.status, 'booked');
    await click('Postage refunds');
    await click('Check refund for ' + label.id);
    await click('Request refund for ' + label.id);
    const r = (await s.snap()).snapshot.data.refunds[0];
    assert.equal(r.status, 'pending');
    s.success(
      await s.event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: 'depot' })
    );
    await click('Refresh');
    const refundState = async () => (await s.read('dashboard')).details.refunds.find(row => row.id === r.id);
    const accepted = await refundState();
    assert.equal(accepted.status, 'pending');
    assert.equal(accepted.ineligible_reason, 'carrier_accepted');
    assert.ok(Number.isFinite(Date.parse(accepted.accepted_at)));
    const afterScan = await page.locator('#content').innerText();
    for (const value of [r.id + ' · pending', accepted.ineligible_reason, accepted.accepted_at]) {
      assert.ok(afterScan.includes(value), value);
    }
    const beforeApproval = (await s.snap()).snapshot;
    assert.equal(
      (await s.event('refund_result', { refund_request_id: r.id, outcome: 'approved' })).status,
      'label_already_accepted'
    );
    await click('Refresh');
    assert.equal(await page.locator('#content').innerText(), afterScan);
    assert.deepEqual(await refundState(), accepted);
    const afterApproval = (await s.snap()).snapshot;
    assert.deepEqual(afterApproval.receipts, beforeApproval.receipts);
    assert.deepEqual(afterApproval.data, beforeApproval.data);
    s.success(
      await s.event('refund_result', {
        refund_request_id: r.id,
        outcome: 'denied',
        reason: 'Parcel accepted'
      })
    );
    await click('Refresh');
    await shot('05-refund');
    const finalRefund = await refundState();
    assert.equal(finalRefund.status, 'denied');
    assert.equal(finalRefund.credit_cents, 0);
    const afterDenial = await page.locator('#content').innerText();
    assert.ok(afterDenial.includes(r.id + ' · denied'));
    assert.ok(afterDenial.includes('credit $0.00'));
    assert.deepEqual((await s.snap()).snapshot.data.ledger, beforeApproval.data.ledger);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        browser: browser.version(),
        viewport: [1280, 900],
        workflows: 5,
        pdf_sha256: label.pdf_hash,
        page_errors: errors
      })
    );
  } finally {
    await browser?.close();
    await host?.close();
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
