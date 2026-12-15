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
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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
    for (const [label, count] of Object.entries({
      'Drive-up access': 21,
      'Elevator access': 25,
      'Climate control': 12,
      'Ground floor': 43,
      Small: 24,
      Medium: 23,
      Large: 24
    })) {
      await page.getByLabel(label, { exact: true }).check();
      assert.equal(await page.locator('.unit').count(), count);
      await click('Clear filters');
    }
    assert.equal(await page.locator('.unit').count(), 71);
    await page.getByLabel('Highest rating').check();
    await page.reload();
    await idle();
    assert.ok(await page.getByLabel('Highest rating').isChecked());
    await click('Clear filters');
    await page.getByLabel('Address, city or ZIP').fill('no-match');
    await click('Find units');
    assert.match(await page.locator('main').innerText(), /No facilities/);
    await page.getByLabel('Address, city or ZIP').fill('Bayhaven');
    await click('Find units');
    await page.locator('.unit').filter({ hasText: '5x10 indoor' }).first().getByRole('button').click();
    await click('Review reservation');
    assert.match(await page.locator('.form-error').innerText(), /move-in date/);
    await page.getByLabel('Move-in date').fill('2026-11-15');
    await confirm('Review reservation');
    await click('Reservations');
    await shot('02-reservation');
    await page.goBack();
    await page.getByRole('heading', { name: 'Find Storage Near You', exact: true }).waitFor();
    await idle();
    assert.equal(await page.getByLabel('Address, city or ZIP').inputValue(), 'Bayhaven');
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
          viewport: [1280, 900],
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
  console.error(e.message);
  process.exitCode = 1;
});
