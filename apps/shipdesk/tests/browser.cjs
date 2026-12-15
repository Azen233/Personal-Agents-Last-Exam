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
      await page
        .getByRole('button', { name, exact: true })
        .or(page.getByRole('link', { name, exact: true }))
        .click();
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
    await page.getByText('Quick Tools', { exact: true }).click();
    await click('Track a package');
    await click('Find a shipment');
    await page.getByRole('searchbox').waitFor();
    await click('Address book');
    assert.ok(await page.getByLabel('Saved name').isVisible());
    await click('Prepare shipment');
    for (const kind of ['envelope', 'tube', 'box']) {
      await page.getByRole('combobox', { name: 'Packaging' }).selectOption(kind);
      await page.locator('.pack-photo img').evaluate(image => image.decode());
      if (kind === 'tube') await shot('01-tube');
    }
    await page.getByLabel('I confirm the complete postal addresses').check();
    await click('Save draft');
    await shot('01-draft');
    await click('Compare rates');
    await shot('02-quote');
    await click('Review ground');
    assert.equal((await s.snap()).snapshot.data.ledger.length, 0);
    await shot('02-confirmation');
    await click('Confirm purchase');
    const label = (await s.snap()).snapshot.data.labels[0];
    await page.reload();
    await idle();
    assert.equal(new URL(page.url()).pathname, '/history');
    await page.getByRole('searchbox').fill('Morgan');
    await page.getByRole('searchbox').press('Enter');
    await idle();
    assert.ok(await page.getByRole('cell', { name: 'Morgan Reed' }).count());
    await click('Details');
    const popupPromise = page.waitForEvent('popup');
    await click('View printable PDF');
    const popup = await popupPromise;
    await popup.waitForURL('blob:**');
    await popup.close();
    await shot('03-history');
    const pending = page.waitForEvent('download');
    await click('Download label');
    const download = await pending;
    const file = fs.readFileSync(await download.path());
    assert.equal(require('node:crypto').createHash('sha256').update(file).digest('hex'), label.pdf_hash);
    await click('Package pickup');
    await page.getByLabel('Morgan Reed · ' + label.tracking_id, { exact: true }).check();
    await click('Preview pickup');
    await click('Back to edit');
    await page.getByLabel('Pickup instructions').fill('Reception desk');
    await click('Preview pickup');
    await click('Confirm pickup');
    await shot('04-pickup');
    const pickup = (await s.snap()).snapshot.data.pickups[0];
    assert.equal(pickup.status, 'booked');
    await click('Postage refunds');
    await click('Check refund');
    await click('Check refund');
    assert.equal(await page.getByRole('button', { name: 'Request refund', exact: true }).count(), 1);
    await shot('05-request');
    await click('Request refund');
    const r = (await s.snap()).snapshot.data.refunds[0];
    assert.equal(r.status, 'pending');
    s.success(
      await s.event('carrier_scan', { label_id: label.id, status: 'accepted', facility_id: 'depot' })
    );
    await click('Refresh');
    const refundState = async () =>
      (await s.read('dashboard')).details.refunds.find((row) => row.id === r.id);
    const accepted = await refundState();
    assert.equal(accepted.status, 'pending');
    assert.equal(accepted.ineligible_reason, 'carrier_accepted');
    assert.ok(Number.isFinite(Date.parse(accepted.accepted_at)));
    const afterScan = await page.locator('#content').innerText();
    for (const value of ['Pending · Morgan Reed', 'Carrier accepted', 'Nov 28, 2026']) {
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
    const row = page.locator('.refund-row').first();
    assert.ok((await row.locator('.refund-tracking').innerText()).startsWith('SD-'));
    assert.ok((await row.locator('small').last().innerText()).includes('Decision'));
    const boxes = await row.locator(':scope > *').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.ok(boxes[0].right < boxes[1].left && boxes[1].right < boxes[2].left);
    await shot('05-refund');
    const finalRefund = await refundState();
    assert.equal(finalRefund.status, 'denied');
    assert.equal(finalRefund.credit_cents, 0);
    const afterDenial = await page.locator('#content').innerText();
    assert.ok(afterDenial.includes('Denied · Morgan Reed'));
    assert.ok(afterDenial.includes('Credit $0.00'));
    assert.deepEqual((await s.snap()).snapshot.data.ledger, beforeApproval.data.ledger);
    assert.equal(await page.getByRole('button', { name: 'Check refund' }).count(), 0);
    await page.goBack();
    await idle();
    assert.equal(new URL(page.url()).pathname, '/pickup');
    await page.goForward();
    await idle();
    assert.equal(new URL(page.url()).pathname, '/refunds');
    await click('Prepare shipment');
    await click('Compare rates');
    await s.admin('advance_time', {
      virtual_now: '2026-11-28T10:16:00Z',
      request_id: 'expire-browser-quote'
    });
    await click('Refresh');
    assert.equal(await page.getByRole('link', { name: 'Review ground' }).count(), 0);
    assert.equal(await page.getByText('Start with a shipment').count(), 1);
    const fixture = require('../fixtures/build.cjs').build('history', 2);
    s.success(await s.admin('load_seed', { ...fixture, request_id: 'populated-browser' }), 'ready');
    await page.goto(host.url + '/history');
    await idle();
    assert.equal(await page.locator('tbody tr').count(), 8);
    await shot('03-populated-history');
    const newest = await page.locator('tbody tr').first().innerText();
    await click('Next page');
    assert.notEqual(await page.locator('tbody tr').first().innerText(), newest);
    await click('Previous page');
    assert.equal(await page.locator('tbody tr').first().innerText(), newest);
    await click('Ship again');
    assert.equal(await page.getByRole('button', { name: 'Update draft' }).count(), 1);
    await click('New draft');
    await page.locator('summary').filter({ hasText: 'Address book' }).click();
    await page.getByLabel('Saved name').fill('Test alias');
    await click('Save address');
    await page.locator('summary').filter({ hasText: 'Address book' }).click();
    await page
      .locator('.line')
      .filter({ hasText: 'Test alias' })
      .getByRole('button', { name: 'Remove address' })
      .click();
    await idle();
    assert.ok(
      !(await s.read('dashboard')).details.saved_addresses.some(
        (row) => row.saved_address_id === 'Test alias'
      )
    );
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
