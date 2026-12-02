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
        'run',
        '--with',
        'playwright',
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
      await require('node:util').promisify(require('node:child_process').execFile)('uv', args);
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
    await shot('01-find');
    await page.getByLabel('City or postal code').fill('no-match');
    await click('Find units');
    assert.match(await page.locator('main').innerText(), /No facilities/);
    await page.getByLabel('City or postal code').fill('Bayhaven');
    await click('Find units');
    await page.getByLabel('Move-in date').fill('2026-11-15');
    await click('Estimate 5x10 indoor');
    await confirm('Reserve 5x10 indoor');
    await click('Reservations');
    await click('Review eRental');
    await shot('02-checkout');
    await click('Confirm');
    await page.reload();
    await idle();
    await click('Storage Units');
    await time('2026-11-15T18:00:00Z');
    await click('Refresh');
    await page.getByLabel('Authorized person').fill('Avery Lake');
    await confirm('Add person');
    await confirm('Open gate');
    await shot('03-storage');
    await click('Payments');
    await confirm('Enable AutoPay');
    await time('2026-12-01T18:00:00Z');
    await click('Refresh');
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
    await click('Refresh');
    await confirm('Review payment');
    await shot('04-payments');
    await click('Move Out');
    await page.getByLabel('Move-out date').fill('2026-12-08');
    await confirm('Save notice');
    await time('2026-12-08T18:00:00Z');
    await click('Refresh');
    for (const label of ['Empty', 'Clean', 'Lock removed'])
      await page.getByLabel(label, { exact: true }).check();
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
    await click('Refresh');
    await shot('05-moveout');
    assert.match(await page.locator('main').innerText(), /closed/);
    const final = (await snap()).snapshot.data;
    assert.deepEqual(errors, []);
    assert.equal(final.rentals[0].autopay, null);
    console.log(
      JSON.stringify(
        {
          passed: true,
          browser: browser.version(),
          viewport: [1280, 900],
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
