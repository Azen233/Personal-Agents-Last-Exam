'use strict';
const assert = require('node:assert/strict');
const { build } = require('../fixtures/build.cjs');
const { parcel } = require('./support.cjs');

module.exports = async function redraw({ s, page, mobile, visit, click, idle, shot, successVisible }) {
  const seed = kind => s.admin('load_seed', { ...build(kind), request_id: 'redraw-' + kind });
  s.success(await seed('ordinary'), 'ready');
  const drafts = async () => (await s.snap()).snapshot.data.drafts;
  for (let i = 0; i < 4; i++) s.success(await s.write('draft_save', { parcel }));
  await page.setViewportSize(mobile);
  await visit('/');
  page.on('dialog', dialog => dialog.accept());
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const weight = page.getByLabel('Weight (g)');
  const to = page.getByRole('combobox', { name: 'To', exact: true });
  const retained = async () => {
    assert.equal(await weight.inputValue(), '777');
    assert.equal(await to.inputValue(), 'addr-shop');
  };
  await to.selectOption('addr-shop');
  await weight.fill('777');
  await click('Refresh');
  await retained();
  await button('Delete draft').click();
  await idle();
  await successVisible();
  await retained();
  await page.locator('summary').filter({ hasText: 'Address book' }).click();
  await page.getByLabel('Saved name').fill('Reception');
  await click('Save address');
  await retained();
  s.success(await s.write('draft_save', { parcel }));
  await click('Save draft');
  await page.locator('#status button').click();
  await idle();
  await retained();
  await weight.evaluate(n => n.scrollIntoView({ block: 'center' }));
  await shot('16-preserved');
  await click('Save draft');
  await successVisible();
  assert.equal((await drafts()).at(-1).parcel.weight_g, 777);
  assert.equal((await drafts()).at(-1).parcel.destination.catalog_address_id, 'addr-shop');

  async function doublePress(name, delay, delta) {
    const before = (await drafts()).length;
    const target = button(name);
    await target.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await target.boundingBox();
    const press = () => page.touchscreen.tap(x + width / 2, y + height / 2);
    await page.waitForFunction(() => !document.querySelector('#content button:disabled'));
    await press();
    await page.waitForTimeout(delay);
    await press();
    await idle();
    assert.equal((await drafts()).length, before + delta, name + ' ' + delay);
    await successVisible();
  }
  for (const delay of [120, 300, 500, 700, 900]) {
    await doublePress('Delete draft', delay, -1);
    await doublePress('Save draft', delay, 1);
  }
  while ((await drafts()).length < 9) s.success(await s.write('draft_save', { parcel }));
  await visit('/?offset=8');
  await click('Delete draft');
  await successVisible();
  assert.equal(await page.getByText('Delete draft').count(), 8);
  assert.equal(new URL(page.url()).searchParams.get('offset'), '0');

  const last = (await drafts()).at(-1);
  const paid = await s.buy();
  const purchased = (await drafts()).at(-1);
  await visit('/?edit=' + purchased.id);
  assert.equal(await button('Update draft').count(), 0);
  assert.equal((await s.write('draft_save', { id: purchased.id, parcel })).status, 'quote_already_used');
  assert.ok((await page.getByRole('link', { name: 'View shipment' }).first().getAttribute('href')).includes(paid.id));
  const q = s.success(await s.write('quote', { id: last.id }));
  await visit('/postage?quote=' + q.id);
  await click('Review Ground');
  s.success(await s.event('tariff_update', require('../examples/scenario.json').payload));
  await click('Confirm purchase');
  await page.getByText('Postage rates changed').waitFor();
  assert.ok((await page.getByText('Edit draft').getAttribute('href')).includes(last.id));
  await shot('17-tariff');
  await click('Compare rates');
  const data = (await s.snap()).snapshot.data;
  assert.equal(data.quotes.at(-1).draft_id, last.id);
  assert.equal(data.ledger.length, 1);
  const unsupported = s.success(await s.write('draft_save', { parcel: { ...parcel, ship_date: '2027-01-18' } }));
  await visit('/');
  await button('Compare rates').click();
  await page.getByText(/Rates are available through January 17/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('edit'), unsupported.id);
  await page.getByText(/Rates are available through January 17/).scrollIntoViewIfNeeded();
  await shot('18-date');
  s.success(await seed('read-only'), 'ready');
  await visit('/?book=open');
  assert.doesNotMatch(await page.locator('main').innerText(), /null|Save address|Catalog address/);
};
