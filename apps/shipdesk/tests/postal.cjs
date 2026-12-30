'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dataset = require('../contribution/dataset.json');
const { build } = require('../fixtures/build.cjs');
const { records, postage, businessDate } = require('../postal.cjs');
const editions = require('../fixtures/retail.json');
const { catalog } = require('../fixtures/minimal.json');
const [from, to] = catalog;
const parcel = { weight_g: 500, length_cm: 20, width_cm: 15, height_cm: 10, package_type: 'box' };
const prices = [
  [990, 1140, 3380],
  [1005, 1110, 3375],
  [1005, 1110, 3375],
  [1045, 1150, 3485],
  [1065, 1170, 3475],
  [1150, 1265, 3755],
  [1150, 1265, 3755],
  [1200, 1315, 3895]
];
const services = ['ground', 'priority', 'express'];
function quote(date, patch = {}, service = 'ground') {
  return postage({ ...parcel, ship_date: date, ...patch }, from, to, service);
}
for (const [i, e] of editions.entries()) {
  const before = new Date(Date.parse(e.effective) - 86400000).toISOString().slice(0, 10);
  for (const [j, id] of services.entries()) {
    const q = quote(e.effective, {}, id);
    assert.equal(q.cents, prices[i][j]);
    assert.ok(q.row.startsWith(e.source_id));
    if (i) assert.ok(quote(before, {}, id).row.startsWith(editions[i - 1].source_id));
    const rows = records.filter((r) => r.source_id === e.source_id && r.service === id);
    assert.equal(rows.length, [74, 70, 71][j]);
    for (const [k, r] of rows.entries()) {
      assert.ok(r.maxOz > (rows[k - 1]?.maxOz || 0));
      assert.equal(r.cents.length, 8);
      assert.ok(r.cents.every((c) => Number.isInteger(c) && c > 0));
    }
  }
}
const date = '2026-11-28';
assert.equal(quote(date, { weight_g: 113 }).cents, 855);
assert.equal(quote(date, { weight_g: 227 }).cents, 1045);
assert.equal(quote(date, { length_cm: 65, package_type: 'tube' }).surcharge, 450);
assert.equal(quote(date, { length_cm: 78, package_type: 'tube' }).surcharge, 1000);
assert.equal(quote(date, { length_cm: 50, width_cm: 40, height_cm: 30 }).surcharge, 2100);
assert.equal(quote(date, { length_cm: 50, width_cm: 40, height_cm: 30 }).row, 'notice-20261004-ground-24');
assert.equal(businessDate(Date.parse('2026-07-03'), 1), '2026-07-06');
assert.equal(businessDate(Date.parse('2025-01-08'), 1), '2025-01-10');
assert.equal(new Set(records.map((r) => r.id)).size, records.length);
assert.equal(businessDate(Date.parse('2026-12-31'), 1), '2027-01-02');
assert.equal(businessDate(Date.parse('2027-01-17'), 1), '2027-01-19');
assert.throws(() => quote('2027-01-18'), { code: 'rate_date_unavailable' });
const inc = (o, k) => (o[k] = (o[k] || 0) + 1);
const bySource = {},
  months = {},
  books = new Set(),
  sizes = new Set(),
  weights = new Set(),
  reasons = new Set(),
  instructions = {},
  lags = new Set(),
  used = {},
  byService = {};
let scans = 0,
  labels = 0,
  synthetic = 0,
  modeled = 0;
for (const record of records) {
  assert.equal(record.provenance, 'real');
  assert.ok(dataset.record_source_ids.includes(record.source_id));
  inc(bySource, record.source_id);
}
for (let i = 0; i < 24; i++) {
  const m = new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 7);
  const end = new Date(Date.UTC(2025, i + 1, 0)).toISOString().slice(0, 10);
  const available = {};
  for (const [j, e] of editions.entries())
    if (e.effective <= end && (!editions[j + 1] || editions[j + 1].effective > m + '-01'))
      available[e.source_id] = bySource[e.source_id];
  for (const r of records) if (r.date?.startsWith(m)) inc(available, r.source_id);
  months[m] = { available, authored: {}, purchases_by_table: {} };
}
for (let sender = 1; sender <= 6; sender++) {
  const { data } = build('history', sender);
  books.add(JSON.stringify(data.catalog.slice(1)));
  for (const type of ['drafts', 'labels', 'pickups', 'refunds', 'ledger'])
    for (const r of data[type]) {
      assert.equal(r.provenance, 'synthetic');
      const m = (r.created_at || r.at || r.purchased_at || r.requested_at).slice(0, 7);
      inc(months[m].authored, type);
      synthetic++;
      if (type === 'labels' || type === 'ledger') modeled++;
    }
  for (const p of data.pickups) {
    inc(instructions, p.instructions);
    if (p.reason) reasons.add(p.reason);
  }
  for (const l of data.labels) {
    const p = l.parcel;
    const q = postage(p, l.origin, l.destination, l.service);
    assert.equal(q.cents, l.cents);
    assert.equal(data.ledger.find((r) => r.label_id === l.id).cents, q.cents);
    inc(used, q.row);
    inc(byService, l.service);
    inc(months[l.purchased_at.slice(0, 7)].purchases_by_table, q.row.slice(0, 15));
    sizes.add([p.length_cm, p.width_cm, p.height_cm].join('x'));
    weights.add(p.weight_g);
    labels++;
    let last = l.purchased_at;
    for (const scan of l.scans) {
      assert.ok(Date.parse(scan.at) > Date.parse(last));
      last = scan.at;
      scans++;
      lags.add(Math.floor((Date.parse(scan.at) - Date.parse(l.purchased_at)) / 3600000));
    }
  }
}
assert.ok(
  books.size === 6 &&
    sizes.size > 100 &&
    weights.size > 100 &&
    lags.size > 30 &&
    reasons.size > 8 &&
    Object.keys(instructions).length > 25
);
assert.ok(Object.values(months).every((m) => m.authored.labels > 0));
for (const [month, counts] of Object.entries(months)) {
  const dated = records.filter((r) => (r.date || r.effective)?.startsWith(month)).length;
  const privateCount = Object.values(counts.authored).reduce((sum, n) => sum + n, 0);
  counts.new_dated_public = dated;
  counts.dated_public_percent = +((100 * dated) / (dated + privateCount)).toFixed(2);
  counts.real_private = 0;
}
const census = {
  public_by_source: bySource,
  shared_public: records.length,
  synthetic,
  modeled_labels_and_ledger: modeled,
  other_synthetic: synthetic - modeled,
  public_percent: +((100 * records.length) / (records.length + synthetic)).toFixed(2),
  real_private: 0,
  monthly: months
};
const params = dataset.sources[0].generation.parameters;
if (process.argv.includes('--write')) {
  params.history = census;
  fs.writeFileSync(
    require.resolve('../contribution/dataset.json'),
    JSON.stringify(dataset, null, 2) + '\n'
  );
} else assert.deepEqual(census, params.history);
console.log(
  JSON.stringify(
    {
      passed: true,
      labels,
      byService,
      distinct_rate_rows_used: Object.keys(used).length,
      books: books.size,
      sizes: sizes.size,
      weights: weights.size,
      scans,
      distinct_scan_hour_offsets: lags.size,
      distinct_pickup_reasons: reasons.size,
      distinct_instructions: Object.keys(instructions).length,
      max_instruction_frequency: Math.max(...Object.values(instructions)),
      ...census
    },
    null,
    2
  )
);
