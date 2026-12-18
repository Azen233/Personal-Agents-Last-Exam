'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { saveAddress, purchaseRoute, resolveRouteLabel } = require('./label-target.cjs');

const catalog = ['home', 'apt-4', 'apt-5'].map(id => ({ id }));
const empty = { saved_addresses: [], labels: [] };
const target = { origin_address_id: 'home', destination_address_id: 'apt-4', ship_date: '2026-12-01' };
const draft = {
  origin: { catalog_address_id: 'home' },
  destination: { saved_address_id: 'family' },
  ship_date: target.ship_date
};
function purchase(sender, sequence, at) {
  const label = { ...purchaseRoute(catalog, sender, draft), purchase_sequence: sequence, purchased_at: at };
  return { ...sender, labels: [...sender.labels, label] };
}

test('a prewritten selector survives saving an address and moving the saved entry to another apartment', () => {
  let sender = saveAddress(catalog, empty, {
    saved_address_id: 'family', catalog_address_id: 'apt-4', display_name: ' Cousin '
  });
  sender = purchase(sender, 1, '2026-11-30T08:00:00Z');
  sender = saveAddress(catalog, sender, { saved_address_id: 'family', catalog_address_id: 'apt-5' });
  assert.equal(sender.saved_addresses[0].display_name, 'Cousin');
  sender = purchase(sender, 2, '2026-11-30T09:00:00Z');
  assert.equal(resolveRouteLabel(sender, target).purchase_sequence, 1);
  assert.equal(resolveRouteLabel(sender, { ...target, destination_address_id: 'apt-5' }).purchase_sequence, 2);
  assert.throws(() => resolveRouteLabel(sender, { ...target, destination_address_id: 'family' }), { code: 'target_not_found' });
  assert.throws(() => saveAddress(catalog, sender, { saved_address_id: 'family', catalog_address_id: 'unknown' }), { code: 'unknown_catalog_address' });
});

test('the same prewritten targets work with zero, one or two purchases, including a tied timestamp', () => {
  let sender = saveAddress(catalog, empty, { saved_address_id: 'family', catalog_address_id: 'apt-4' });
  const earliest = { ...target, select: 'earliest' };
  const latest = { ...target, select: 'latest' };
  const at = '2026-11-30T08:00:00Z';
  for (const key of [target, earliest, latest]) {
    assert.throws(() => resolveRouteLabel(sender, key), { code: 'target_not_found' });
  }
  sender = purchase(sender, 1, at);
  for (const key of [target, earliest, latest]) {
    assert.equal(resolveRouteLabel(sender, key), sender.labels[0]);
  }
  sender = purchase(sender, 2, at);
  sender.labels.reverse(); // Loaded order must not decide the tie.
  assert.throws(() => resolveRouteLabel(sender, target), { code: 'ambiguous_target' });
  assert.equal(resolveRouteLabel(sender, earliest).purchase_sequence, 1);
  assert.equal(resolveRouteLabel(sender, latest).purchase_sequence, 2);
});
