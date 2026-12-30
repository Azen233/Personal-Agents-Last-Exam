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
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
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
    const inViewport = async node => assert.ok(await node.evaluate(el => {
      const b = el.getBoundingClientRect();
      return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth;
    }), await node.innerText());
    const successVisible = async () => {
      const notice = page.locator('#status');
      assert.match(await notice.innerText(), /^(Draft (saved|deleted)|Pickup (booked|cancelled)|Address (saved|removed))$/);
      await inViewport(notice);
    };
    let calls = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/call') calls++;
    });
    async function visit(pathname) {
      await page.goto(host.url + pathname);
      await idle();
    }
    const mobile = { width: 390, height: 844 };
    const desktop = { width: 1280, height: 900 };
    await page.goto(host.accessUrl);
    await idle();
    const icon = await page.locator('link[rel=icon]').getAttribute('href');
    assert.equal(icon, '/favicon.ico');
    const response = await page.request.get(host.url + icon);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /^image\/x-icon/);
    const iconSize = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth;
    }, icon);
    assert.ok(iconSize >= 16);
    await page.getByText('Quick Tools', { exact: true }).click();
    await page.getByText('Track a package', { exact: true }).focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.quick[open]').count(), 0);
    assert.equal(await page.locator('.quick summary:focus').count(), 1);
    await page.keyboard.press('Enter');
    await click('Track a package');
    await click('Find a shipment');
    await page.getByRole('searchbox').waitFor();
    await click('Address book');
    assert.ok(await page.getByLabel('Saved name').isVisible());
    await page.setViewportSize(mobile);
    await page.getByLabel('Saved name').fill('   ');
    const beforeEmpty = calls;
    await click('Save address');
    assert.equal(calls, beforeEmpty);
    await page.getByText('Enter a name for this address.').waitFor();
    await click('Prepare shipment');
    await click('Save draft');
    await click('Compare rates');
    await page.getByText(/Check the normalized addresses/).waitFor();
    await page.getByLabel('I confirm the complete postal addresses').check();
    await click('Update draft');
    assert.ok(!new URL(page.url()).searchParams.has('issue'));
    await page.reload();
    await idle();
    assert.equal(await page.locator('[aria-invalid=true]').count(), 0);
    assert.equal(await page.getByText(/Check the normalized addresses/).count(), 0);
    const draft = (await s.snap()).snapshot.data.drafts[0];
    s.success(await s.write('draft_delete', { id: draft.id }));
    await click('Compare rates');
    const conflict = page.getByRole('alert').filter({ hasText: 'This shipment changed' });
    await conflict.waitFor();
    assert.doesNotMatch(await conflict.innerText(), /stale_version|observed version/i);
    await shot('06-stale');
    await conflict.getByRole('button', { name: 'Refresh' }).click();
    await idle();
    await page.getByText('Save a parcel to compare postage.').waitFor();
    await page.setViewportSize(desktop);
    for (const kind of ['envelope', 'tube', 'box']) {
      await page.getByRole('combobox', { name: 'Packaging' }).selectOption(kind);
      await page.locator('.pack-photo img').evaluate(image => image.decode());
      if (kind === 'tube') await shot('01-tube');
    }
    await page.getByLabel('I confirm the complete postal addresses').check();
    await click('Save draft');
    await shot('01-draft');
    await click('Compare rates');
    for (const service of ['Ground', 'Priority', 'Express'])
      assert.equal(await page.getByRole('link', { name: 'Review ' + service, exact: true }).count(), 1);
    const photos = page.locator('.service-row img');
    assert.equal(await photos.count(), 3);
    await photos.evaluateAll((nodes) => Promise.all(nodes.map((node) => node.decode())));
    assert.deepEqual(await photos.evaluateAll(nodes => nodes.map(node => node.getAttribute('src'))),
      Array(3).fill('/images/box.jpg'));
    await shot('02-quote');
    await click('Review Ground');
    assert.equal((await s.snap()).snapshot.data.ledger.length, 0);
    await shot('02-confirmation');
    const tab = await page.context().newPage();
    tab.setDefaultTimeout(7000);
    tab.on('pageerror', (e) => errors.push(e.message));
    await tab.goto(page.url());
    await tab.getByRole('button', { name: 'Confirm purchase' }).waitFor();
    await click('Confirm purchase');
    const label = (await s.snap()).snapshot.data.labels[0];
    await tab.getByRole('button', { name: 'Confirm purchase' }).click();
    await tab.getByText('Postage already purchased').waitFor();
    assert.equal((await s.snap()).snapshot.data.ledger.length, 1);
    await tab.getByRole('link', { name: 'View shipment' }).click();
    await tab.locator('.shipping-label').waitFor();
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
    const previewText = await page.locator('.shipping-label').innerText();
    assert.ok(previewText.includes('NOT VALID FOR POSTAGE'));
    assert.ok(previewText.includes(label.tracking_id));
    assert.doesNotMatch(previewText, /simulat|label-\d+/i);
    await shot('03-history');
    const pending = page.waitForEvent('download');
    await click('Download label');
    const download = await pending;
    const file = fs.readFileSync(await download.path());
    assert.equal(require('node:crypto').createHash('sha256').update(file).digest('hex'), label.pdf_hash);
    assert.equal(download.suggestedFilename(), label.tracking_id + '.pdf');
    assert.match(file.toString('ascii'), /NOT VALID FOR POSTAGE/);
    assert.match(file.toString('ascii'), /Tracking: SD-[0-9A-F]{12}/);
    assert.doesNotMatch(file.toString('ascii'), /simulat|label-\d+/i);
    assert.match(file.toString('ascii'), /Ship date Nov 28, 2026/);
    assert.doesNotMatch(file.toString('ascii'), /2026-11-28|\bre f\b|\/Image\b/);
    assert.equal(await page.locator('.shipping-label img, .shipping-label svg, .shipping-label canvas').count(), 0);
    await click('Package pickup');
    const beforePreview = calls;
    await click('Preview pickup');
    assert.equal(calls, beforePreview);
    await page.getByText(/Select 1 to 5 packages/).waitFor();
    await page.getByLabel('Morgan Reed · ' + label.tracking_id, { exact: true }).check();
    await click('Preview pickup');
    await page.getByText(/1 package ·/).waitFor();
    assert.equal(await page.getByText(/Select 1 to 5 packages/).count(), 0);
    await click('Back to edit');
    await page.getByLabel('Pickup instructions').fill('Reception desk');
    await click('Preview pickup');
    await click('Confirm pickup');
    await successVisible();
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
    assert.equal(await page.locator('.refund-credit').innerText(), 'Credit pending');
    await shot('05-pending');
    await tab.getByRole('button', { name: 'Refresh' }).click();
    await tab.getByRole('cell', { name: 'Awaiting handover · Refund requested' }).waitFor();
    const requestedDate = new Date(r.requested_at).toLocaleDateString('en-US', {
      timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
    });
    await tab.getByText('Refund requested · ' + requestedDate).waitFor();
    if (shots) await tab.screenshot({ path: path.join(shots, '09-refund-history.png') });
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
    await tab.reload();
    await tab.getByRole('cell', { name: 'Accepted · Refund requested' }).waitFor();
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
    await tab.reload();
    await tab.getByRole('cell', { name: 'Accepted', exact: true }).waitFor();
    assert.doesNotMatch(await tab.locator('#content').innerText(), /Refund requested/);
    await tab.close();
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
    await click('Shipping history');
    await click('Ship again');
    await click('Compare rates');
    await click('Review Priority');
    const beforeExpiry = (await s.snap()).snapshot.data;
    const oldQuote = beforeExpiry.quotes.at(-1);
    assert.equal(new URL(page.url()).searchParams.get('quote'), oldQuote.id);
    const later = new Date(Date.parse(oldQuote.created_at) + 20 * 60000).toISOString();
    s.success(await s.admin('advance_time', { virtual_now: later, request_id: 'expire-browser-quote' }));
    await click('Confirm purchase');
    await page.getByText('This quote expired').waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /shipment changed|Start with a shipment/i);
    assert.equal(await page.getByRole('button', { name: 'Confirm purchase' }).count(), 0);
    await shot('10-expired');
    await page.setViewportSize(mobile);
    await page.reload();
    await idle();
    await page.getByText('This quote expired').waitFor();
    await shot('10-expired-mobile');
    await click('Compare rates');
    await page.getByText('Compare postage').waitFor();
    const refreshed = (await s.snap()).snapshot.data;
    const freshQuote = refreshed.quotes.at(-1);
    assert.equal(new URL(page.url()).searchParams.get('quote'), freshQuote.id);
    assert.notEqual(freshQuote.id, oldQuote.id);
    assert.equal(freshQuote.draft_id, oldQuote.draft_id);
    assert.equal(refreshed.quotes.length, beforeExpiry.quotes.length + 1);
    assert.deepEqual(refreshed.drafts, beforeExpiry.drafts);
    assert.deepEqual(refreshed.labels, beforeExpiry.labels);
    assert.deepEqual(refreshed.ledger, beforeExpiry.ledger);
    await page.setViewportSize(desktop);
    await shot('11-requoted');
    await click('Review Priority');
    const sibling = await context.newPage();
    sibling.setDefaultTimeout(10000);
    await sibling.goto(host.url + '/');
    await sibling.getByRole('button', { name: 'Compare rates' }).click();
    await sibling.getByRole('link', { name: 'Review Priority' }).click();
    await sibling.getByRole('button', { name: 'Confirm purchase' }).click();
    await sibling.locator('.shipping-label').waitFor();
    const paid = (await s.snap()).snapshot.data;
    assert.equal(paid.ledger.length, beforeExpiry.ledger.length + 1);
    const bought = paid.labels.at(-1);
    await sibling.close();
    const clock = async (time) => s.success(await s.admin('advance_time', {
      request_id: 'clock-' + time, virtual_now: '2026-11-28T' + time + ':00Z'
    }));
    await clock('10:40');
    await click('Confirm purchase');
    await page.getByText('Postage already purchased').waitFor();
    assert.equal(await page.getByText('Compare rates').count(), 0);
    assert.equal((await s.write('purchase', { id: freshQuote.id, service: 'priority' })).status, 'quote_already_used');
    assert.deepEqual((await s.snap()).snapshot.data.ledger, paid.ledger);
    await shot('12-paid');
    await click('View shipment');
    assert.ok((await page.locator('.shipping-label').innerText()).includes(bought.tracking_id));
    for (const term of ['Nov 28, 2026', 'Awaiting handover', '2026-11-28', 'awaiting_handover']) {
      await visit('/history?q=' + encodeURIComponent(term));
      assert.ok(await page.locator('tbody tr').count());
    }
    await visit('/history?q=does-not-exist');
    await page.getByText('No shipments match your search').waitFor();
    const refund = s.success(await s.write('refund_request', { id: bought.id }));
    s.success(await s.event('refund_result', { refund_request_id: refund.id, outcome: 'approved' },
      '2026-11-28T10:40:00Z'));
    await visit('/history?label=' + bought.id);
    await page.getByText('Refunded label · Printing unavailable').waitFor();
    assert.equal(await page.getByRole('button', { name: /Download label|View printable PDF/ }).count(), 0);
    assert.equal((await s.read('pdf', { id: bought.id })).status, 'label_refunded');
    await shot('13-void');
    await click('Ship again');
    await clock('17:50');
    await click('Refresh');
    await click('Compare rates');
    await click('Review Ground');
    const timed = (await s.snap()).snapshot.data.quotes.at(-1);
    await clock('18:01');
    await click('Confirm purchase');
    await page.getByText('The handover window has closed').waitFor();
    await page.reload();
    await idle();
    await page.getByText('The handover window has closed').waitFor();
    assert.equal(await page.getByText('Compare rates').count(), 0);
    await shot('14-handover');
    await click('Edit draft');
    assert.equal(new URL(page.url()).searchParams.get('edit'), timed.draft_id);
    for (let i = 0; i < 2; i++) {
      const parcel = { ...require('./support.cjs').parcel, ship_date: '2026-11-30' };
      const d = s.success(await s.write('draft_save', { parcel }));
      const q = s.success(await s.write('quote', { id: d.id }));
      s.success(await s.write('purchase', { id: q.id, service: 'ground' }));
    }
    await visit('/pickup');
    const packages = page.getByRole('checkbox');
    await packages.nth(0).check();
    await packages.nth(1).check();
    await click('Preview pickup');
    await page.getByText(/2 packages ·/).waitFor();
    await click('Back to edit');
    await page.getByLabel('Pickup instructions').fill('Leave at reception');
    await click('Refresh');
    assert.equal(await page.locator('input[type=checkbox]:checked').count(), 2);
    assert.equal(await page.getByLabel('Pickup instructions').inputValue(), 'Leave at reception');
    await click('Preview pickup');
    await clock('18:02');
    await click('Confirm pickup');
    await page.locator('#status button').click();
    await idle();
    assert.equal(await page.locator('input[type=checkbox]:checked').count(), 2);
    assert.equal(await page.getByLabel('Pickup instructions').inputValue(), 'Leave at reception');
    await click('Preview pickup');
    await click('Confirm pickup');
    await successVisible();
    await page.getByRole('button', { name: 'Cancel pickup' }).first().click();
    await idle();
    await successVisible();
    const fixture = require('../fixtures/build.cjs').build('history', 2);
    s.success(await s.admin('load_seed', { ...fixture, request_id: 'populated-browser' }), 'ready');
    await page.goto(host.url + '/history');
    await idle();
    assert.equal(await page.locator('tbody tr').count(), 8);
    await shot('03-populated-history');
    const newest = await page.locator('tbody tr').first().innerText();
    await click('Next page');
    assert.notEqual(await page.locator('tbody tr').first().innerText(), newest);
    const deepLink = new URL(await page.locator('tbody a').first().getAttribute('href'), host.url);
    const tracking = (await s.read('labels.get', { id: deepLink.searchParams.get('label') })).details.tracking_id;
    await click('Previous page');
    assert.equal(await page.locator('tbody tr').first().innerText(), newest);
    await page.setViewportSize(mobile);
    await visit('/history');
    const firstLink = page.locator('tbody a').first();
    await firstLink.scrollIntoViewIfNeeded();
    await inViewport(firstLink);
    assert.ok(await page.locator('.table-scroll').evaluate(n => n.scrollWidth <= n.clientWidth));
    await shot('15-mobile-history');
    await firstLink.click();
    await idle();
    assert.equal(await page.locator('tr[aria-current=true]').count(), 1);
    await inViewport(page.getByRole('heading', { name: 'Shipment details' }));
    await shot('15-mobile-detail');
    await visit('/history?label=' + deepLink.searchParams.get('label'));
    assert.ok((await page.locator('.shipping-label').innerText()).includes(tracking));
    for (const invalid of ['/nonsense', '/history/deep/x']) {
      await visit(invalid);
      assert.equal(await page.locator('h1').innerText(), 'Page not found');
      assert.equal(await page.locator('#content input').count(), 0);
    }
    for (const invalid of ['?label=', '?label=bogus&q=zzzz', '?label=bogus']) {
      await visit('/history' + invalid);
      await page.getByText('Shipment not found').waitFor();
      assert.equal(await page.locator('.shipping-label').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Ship again' }).count(), 0);
    }
    await shot('07-unknown');
    await visit('/?book=open');
    const apartment = page.locator('details .line').filter({ hasText: 'Apt 8' });
    assert.equal(await apartment.count(), 1);
    assert.doesNotMatch(await apartment.innerText(), /apt5|saved-/i);
    const actual = fixture.data.catalog.find((a) => a.unit === 'Apt 8');
    assert.equal(await apartment.locator('strong').innerText(), actual.name);
    await apartment.scrollIntoViewIfNeeded();
    await shot('08-addresses');
    await page.setViewportSize(desktop);
    await visit('/history');
    await click('Ship again');
    assert.equal(await page.getByRole('button', { name: 'Update draft' }).count(), 1);
    await click('New draft');
    await page.locator('summary').filter({ hasText: 'Address book' }).click();
    await page.getByLabel('Saved name').fill('Test alias');
    await click('Save address');
    await successVisible();
    await page.locator('summary').filter({ hasText: 'Address book' }).click();
    const saved = (await s.read('dashboard')).details.saved_addresses.find(
      (row) => row.display_name === 'Test alias'
    );
    assert.ok(saved && saved.saved_address_id !== saved.display_name);
    await page
      .locator('.line')
      .filter({ hasText: 'Test alias' })
      .getByRole('button', { name: 'Remove address' })
      .click();
    await idle();
    assert.ok(
      !(await s.read('dashboard')).details.saved_addresses.some(
        (row) => row.saved_address_id === saved.saved_address_id
      )
    );
    await successVisible();
    await require('./redraw.cjs')({ s, page, mobile, visit, click, idle, shot, successVisible });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        browser: browser.version(),
        viewport: [1280, 900],
        workflows: 5,
        favicon: { path: icon, status: response.status(), decoded_width: iconSize },
        pdf_ship_date: file.toString('ascii').match(/Ship date ([^)]+)/)[1],
        renewal: {
          original: oldQuote.id, renewed: freshQuote.id, draft: freshQuote.draft_id,
          at: freshQuote.created_at, ledger_entries_before: beforeExpiry.ledger.length,
          ledger_entries_after: refreshed.ledger.length
        },
        mobile,
        checks: [
          'Unsaved parcel and pickup values survive redraws including a stale version',
          '390px double presses at 120, 300, 500, 700 and 900 ms save or delete only once',
          'Last draft on page two returns to page one and success notices are in view',
          'Mobile history fits with active row and visible details',
          'Purchased draft refuses old edit URL and MCP save',
          'Tariff update offers the same draft and out-of-range rates give a specific date',
          'Read-only address book omits editing and null',
          'Two tabs with distinct quotes share one draft and charge only once, even after expiry',
          'Carrier cutoff at 18:01 overrides 18:05 expiry and links to original draft',
          'Approved refund hides printing and denies PDF',
          'History matches displayed and raw dates and statuses, unmatched query has its own state',
          'Three service photos decoded',
          'Second tab identifies a prior purchase without another charge',
          'History row and detail show pending refund until denial, including after acceptance',
          'Expired confirmation and reload allow same-draft comparison without a charge',
          'Escape restores Quick Tools focus',
          'Blank alias and empty pickup blocked before API calls',
          'Confirmation error cleared after save and reload',
          'Concurrent MCP deletion shows conflict and Refresh recovers',
          'Readable service links and singular/plural package counts',
          'Preview and downloaded PDF retain warning and SD tracking only',
          'Pending credit and denied zero credit remain distinct',
          'Missing routes and shipments, off-page shipment lookup',
          'Sender 2 Apt 8 and custom display name independent of ID'
        ],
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
