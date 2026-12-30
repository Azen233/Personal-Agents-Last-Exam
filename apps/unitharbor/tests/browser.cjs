'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { Client } = require('../../../runtime/client.cjs'),
  { start } = require('../../../runtime/web/server.cjs');
const { build } = require('../fixtures/build.cjs');
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unit-web-')),
    registry = path.resolve(__dirname, '../registry.json'),
    run = 'unit-web';
  const infra = new Client('unitharbor', 'infra', run, dir, 'fixture-driver', {
    registry,
    initialProfile: 'sandbox'
  });
  let host,
    browser,
    seq = 0;
  const snap = () => infra.call('env.snapshot');
  async function admin(op, args) {
    const res = await infra.call('env.' + op, { ...args, expected_version: (await snap()).version });
    assert.ok(['ready', 'committed'].includes(res.status), JSON.stringify(res));
  }
  try {
    await infra.initialize();
    await snap();
    await admin('load_seed', { ...build('new'), request_id: 'new' });
    host = await start({ app: 'unitharbor', run, registry, stateDir: dir, profile: 'sandbox' });
    if (process.env.LAYOUT_FACTS) {
      const out = path.resolve(__dirname, '../evidence/layout');
      const args = [
        process.env.LAYOUT_FACTS,
        path.join(out, 'candidate.json'),
        'find=' + host.url + '/',
        '--first',
        host.accessUrl,
        '--width',
        '1280',
        '--height',
        '900',
        '--shots',
        path.join(out, 'shots-app')
      ];
      await require('node:util').promisify(require('node:child_process').execFile)(
        process.env.LAYOUT_PYTHON || 'python3',
        args
      );
    }
    browser = await chromium.launch({ channel: 'chrome' });
    const width = Number(process.env.UNIT_WIDTH || 1280);
    const viewport = { width, height: width === 390 ? 844 : 900 };
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const idle = () => page.locator('body[aria-busy="false"]').waitFor();
    async function click(text) {
      await page.getByRole('button', { name: text, exact: true }).first().click();
      await idle();
    }
    async function confirm(text) {
      await click(text);
      await click('Confirm');
      assert.ok(!(await page.locator('dialog').isVisible()));
    }
    async function shot(name) {
      if (process.argv[2]) {
        fs.mkdirSync(process.argv[2], { recursive: true });
        await page.screenshot({ path: path.join(process.argv[2], name + '.png') });
      }
    }
    const time = (at) => admin('advance_time', { virtual_now: at, request_id: 'clock-' + ++seq });
    await page.goto(host.accessUrl);
    await idle();
    await page.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    assert.equal(await page.locator('.facility img').count(), 7);
    await shot('01-find');
    for (const width of [390, 1920, 1280]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url() + ' width ' + width);
      await fits();
      assert.equal(await page.locator('.map a').count(), 7);
      for (const value of ['vehicle', 'boat', 'rv']) {
        await page.getByLabel('Storage or parking').selectOption(value);
        assert.equal(await page.locator('.unit').count(), value === 'rv' ? 1 : 3);
      }
      await shot('06-parking-' + width);
      await click('Clear filters');
      await page.getByLabel('Storage type').selectOption('always');
      await page.getByText(/No 24-hour access/).waitFor();
      await page.getByLabel('Storage type').selectOption('business');
      assert.ok(await page.locator('.unit').count());
      await click('Clear filters');
      await page.locator('.map a').first().click();
      await page.getByText('Directions and contact').waitFor();
      await page.getByText('Directions and contact').click();
      await page.getByText(/Customer reviews/).click();
      assert.equal(await page.locator('.unit').count(), 12);
      await fits();
      await shot('07-detail-' + width);
      await page.reload();
      await idle();
      assert.equal(await page.locator('.unit').count(), 12);
      await page.getByRole('link', { name: 'Locations', exact: true }).first().click();
      await page.getByText('Find storage in Sacramento').waitFor();
      await fits();
      await page.locator('.utility > a').last().click();
      await page.getByText(/Select a size/).waitFor();
      await fits();
      await page.locator('#content a[href*="size="]').first().click();
      await idle();
      await page.locator('.count').waitFor();
      assert.match(await page.locator('.count').innerText(), /12 offers/);
      await click('Clear filters');
      await page.locator('.account summary').click();
      await page.locator('.account a').first().click();
      await page.getByRole('heading', {name:'Reservations',exact:true}).waitFor();
      await click('Find Storage');
      await fits();
    }
    await page.setViewportSize(viewport);
    for (const [label, count] of Object.entries({
      'Drive-up access': 24,
      'Elevator access': 25,
      'Climate control': 12,
      'Ground floor': 46,
      Small: 24,
      Medium: 23,
      Large: 27
    })) {
      await page.getByLabel(label, { exact: true }).check();
      assert.ok((await page.locator('.count').innerText()).endsWith(count + ' offers'));
      await click('Clear filters');
    }
    assert.equal(await page.locator('.unit').count(), 21);
    await page.getByLabel('Highest rating').check();
    await page.reload();
    await idle();
    assert.ok(await page.getByLabel('Highest rating').isChecked());
    await click('Clear filters');
    await page.getByLabel('Address, city or ZIP').fill('no-match');
    await click('Find units');
    assert.match(await page.locator('main').innerText(), /No facilities/);
    await page.getByLabel('Address, city or ZIP').fill('San Francisco');
    await click('Find units');
    await page.locator('.unit').filter({ hasText: "5' × 10'" }).first().getByRole('button').click();
    await click('Review reservation');
    assert.match(await page.locator('.form-error').innerText(), /move-in date/);
    await page.getByLabel('Move-in date').fill('2026-11-15');
    await confirm('Review reservation');
    await click('Reservations');
    await shot('02-reservation');
    await page.goBack();
    await page.getByRole('heading', { name: 'Find Storage Near You', exact: true }).waitFor();
    await idle();
    assert.equal(await page.getByLabel('Address, city or ZIP').inputValue(), 'San Francisco');
    assert.equal(new URL(page.url()).searchParams.get('date'), '2026-11-15');
    await page.goForward();
    await page.getByRole('heading', { name: 'Reservations', exact: true }).waitFor();
    await idle();
    await click('Review eRental');
    assert.doesNotMatch(await page.locator('dialog').innerText(), /Authorized people|Status\s+scheduled/);
    await shot('02-checkout');
    await click('Confirm');
    await page.reload();
    await idle();
    await click('Storage Units');
    await time('2026-11-15T18:00:00Z');
    await page.reload();
    await idle();
    await click('Add person');
    assert.match(await page.locator('.form-error').innerText(), /name/);
    await page.getByLabel('Authorized person').fill('Avery Lake');
    await confirm('Add person');
    await confirm('Open gate');
    await shot('03-storage');
    await click('Payments');
    await confirm('Enable AutoPay');
    await time('2026-12-01T18:00:00Z');
    await page.reload();
    await idle();
    const projection = (await host.client.call('unitharbor.account', {})).details,
      r = projection.rentals[0];
    const pending = projection.payments.find((p) => p.status === 'submitted');
    assert.ok(pending);
    await admin('apply_event', {
      event: {
        event_id: 'decline',
        operation: 'unitharbor.payment_result',
        at: '2026-12-01T18:00:00Z',
        payload: {
          payment_attempt_id: pending.id,
          outcome: 'failed',
          provider_reference: 'decline',
          reason: 'Card expired'
        }
      }
    });
    await page.reload();
    await idle();
    const amount = page.getByLabel('Amount in dollars'),
      value = await amount.inputValue();
    for (const invalid of ['', '-2', '1.999', '90000']) {
      await amount.fill(invalid);
      await click('Review payment');
      assert.match(await page.locator('.form-error').innerText(), /dollar amount/);
      assert.ok(!(await page.locator('dialog').isVisible()));
    }
    await amount.fill(value);
    await confirm('Review payment');
    const statement = await page.locator('main').innerText();
    assert.match(statement, /AutoPay · Failed/);
    assert.match(statement, /Payment · Pending/);
    assert.match(statement, /Card expired/);
    assert.doesNotMatch(statement, /auto:rental-|paid:rental-|card-valid|monthly_rent|payment-\d/);
    await shot('04-payments');
    await click('Move Out');
    await click('Save notice');
    assert.match(await page.locator('.form-error').innerText(), /move-out date/);
    await page.getByLabel('Move-out date').fill('2026-12-08');
    await confirm('Save notice');
    await time('2026-12-08T18:00:00Z');
    await page.reload();
    await idle();
    for (const label of ['Empty', 'Clean', 'Lock removed'])
      await page.getByLabel(label, { exact: true }).check();
    await shot('05-checklist');
    await confirm('Report completion');
    const report = (await snap()).snapshot.data.reports[0];
    await admin('apply_event', {
      event: {
        event_id: 'close',
        at: '2026-12-08T18:00:00Z',
        operation: 'unitharbor.moveout_result',
        payload: { rental_id: r.id, completion_report_id: report.id, outcome: 'completed' }
      }
    });
    await page.reload();
    await idle();
    await shot('05-moveout');
    assert.match(await page.locator('main').innerText(), /Closed/);
    const final = (await snap()).snapshot.data;
    await admin('load_seed', { ...build('history', 1), request_id: 'long-history' });
    await page.evaluate(() => {
      location.hash = 'Payments';
    });
    await page.getByRole('heading', { name: 'Payments', exact: true }).waitFor();
    await idle();
    const months = await page.locator('.statement-month').count();
    assert.ok(months > 10);
    await page.locator('.statement-month summary').last().click();
    assert.match(await page.locator('.statement-month').last().innerText(), /Move-in payment · Posted/);
    await shot('04-history');
    await page.reload();
    await idle();
    assert.equal(await page.locator('.statement-month').count(), months);
    await click('Reservations');
    assert.doesNotMatch(await page.locator('main').innerText(), /reservation-1|consumed|T[0-9]{2}:/);
    await shot('02-rented');
    assert.deepEqual(errors, []);
    assert.equal(final.rentals[0].autopay, null);
    console.log(
      JSON.stringify(
        {
          passed: true,
          browser: browser.version(),
          viewport: [width, viewport.height],
          discovery_widths: [390, 1920, 1280],
          statement_months: months,
          tenant: final.account_id,
          unit: r.unit,
          auto_attempt: pending.id,
          manual_attempt: final.payments.at(-1).id,
          completion_report: report.id,
          final_state: final.rentals[0].status,
          page_errors: errors
        },
        null,
        2
      )
    );
  } finally {
    await browser?.close();
    await host?.close();
    await infra.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
