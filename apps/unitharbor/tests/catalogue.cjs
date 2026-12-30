'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { build } = require('../fixtures/build.cjs');
const { localDate } = require('../billing.cjs');
const dir = path.resolve(__dirname, '../evidence/data');
const labels = require('../evidence/data/labels.json');
const kinds = ['reservations', 'rentals', 'ledger', 'payments', 'reports', 'changes', 'events'];
const seed = build('new');
const records = { facilities: [], offers: [] };
for (const { types, ...f } of seed.data.facilities) {
  records.facilities.push({ ...f, observed: '2026-12-14' });
  for (const type of types) {
    records.offers.push({ ...type, facility: f.id, ground: type.floor === 1, vehicle: !!type.vehicle, boat: !!type.boat, observed: '2026-12-14' });
  }
}
const counts = {};
for (const key of ['Small', 'Medium', 'Large', 'ground', 'lift', 'driveup', 'climate']) {
  counts[key] = records.offers.filter((t) => t.available.length && (t.band === key || t[key])).length;
  assert.ok(counts[key] >= 5, key);
}
const sizes = [];
for (const k of kinds) records[k] = [];
for (let tenant = 1; tenant <= 8; tenant++) {
  const fixture = build('history', tenant);
  const d = fixture.data;
  const bytes = Buffer.byteLength(JSON.stringify(fixture));
  assert.ok(bytes < 2 * 1024 * 1024);
  sizes.push(bytes);
  for (const k of kinds)
    for (const row of d[k]) {
      const id = [d.account_id, k, row.id].join('/');
      records[k].push({ ...row, id, day: localDate(row.decided_at || row.closed_at || row.at) });
      labels[id] = { label: 'synthetic', source_id: 'authored' };
    }
}
const earlier = [];
for (const row of records.offers) {
  for (let month = 0; month < 23; month++) {
    const observed = new Date(Date.UTC(2025, month, 1)).toISOString().slice(0, 10);
    const id = row.id + '-' + observed.slice(0, 7);
    labels[id] = {
      label: 'filled',
      based_on: row.id,
      reason: 'No dated archive. Carry December terms backward for simulation.'
    };
    earlier.push({ ...row, id, observed, provenance: 'filled' });
  }
}
records.offers.push(...earlier);
for (const [name, value] of Object.entries({ 'audit-seed.json': records, 'labels.json': labels })) {
  const file = path.join(dir, name);
  if (process.argv.includes('--write')) fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  else assert.deepEqual(JSON.parse(fs.readFileSync(file)), value);
}
console.log(
  JSON.stringify(
    {
      counts,
      observed: { facilities: records.facilities.length, offers: seed.data.facilities.flatMap(f => f.types).length },
      filters: Object.fromEntries(['storage', 'vehicle', 'boat', 'rv', 'business', 'always', ...new Set(records.offers.map(t => t.size))].map(key => {
        const count = records.offers.filter(t => {
          if (t.observed !== '2026-12-14') return false;
          if (key === 'storage') return !t.vehicle;
          if (key === 'business') return !t.vehicle && (t.driveup || t.climate);
          if (key === 'always') {
            const site = records.facilities.find(f => f.id === t.facility);
            return site.opens === 0 && site.closes === 24;
          }
          return t[key] || t.size === key;
        }).length;
        return [key, { count, minimum_met: count >= 5 }];
      })),
      sizes,
      offers: records.offers.length,
      private: kinds.reduce((n, k) => n + records[k].length, 0)
    },
    null,
    2
  )
);
