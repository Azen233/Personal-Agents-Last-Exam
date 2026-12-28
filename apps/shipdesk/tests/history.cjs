'use strict';
const assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const { build, names } = require('../fixtures/build.cjs');
const { session } = require('./support.cjs');
async function main() {
  const s = await session('history');
  let nonce = 0, correctedReasons = 0;
  const monthly = {},
    monthlyRecords = {},
    dates = new Set(),
    senders = [],
    smoke = [];
  async function load(args) {
    s.success(await s.admin('load_seed', { ...args, request_id: 'load-' + ++nonce }), 'ready');
    return (await s.snap()).snapshot;
  }
  try {
    for (const name of names) {
      const snapshot = await load(build(name));
      const d = (await s.read('dashboard')).details;
      if (name === 'read-only')
        assert.equal((await s.write('draft_delete', { id: 'draft-1' })).status, 'permission_denied');
      if (name === 'missed-pickup') assert.equal(d.pickups[0].status, 'missed');
      if (name === 'incomplete-address')
        assert.equal((await s.write('quote', { id: d.drafts[0].id })).status, 'missing_apartment');
      if (name === 'refund-race') assert.equal(d.refunds[0].status, 'pending');
      smoke.push({
        name,
        labels: d.labels.length,
        assets: snapshot.resources.bundle.catalog.assets.length
      });
    }
    for (let sender = 1; sender <= 6; sender++) {
      const fixture = build('history', sender);
      const snapshot = await load(fixture),
        d = (await s.read('dashboard')).details;
      assert.ok(d.labels.length > 0);
      if (sender === 1) {
        const holiday = d.labels.find((l) => l.purchased_at.startsWith('2026-11-25'));
        assert.equal(holiday.ship_date, '2026-11-27');
      }
      const records = require('../plugin.cjs')
        .records(snapshot.data)
        .filter((r) => r.provenance === 'synthetic');
      for (const r of records) {
        const at =
          r.created_at || r.purchased_at || r.at || r.requested_at || r.visited_at || r.pickup_date;
        dates.add(at.slice(0, 10));
        for (const other of [
          r.visited_at,
          r.decided_at,
          r.accepted_at,
          ...(r.scans || []).map((scan) => scan.at)
        ]) {
          if (other) dates.add(other.slice(0, 10));
        }
        const month = at.slice(0, 7);
        monthlyRecords[month] = (monthlyRecords[month] || 0) + 1;
      }
      for (const l of d.labels) {
        const month = l.purchased_at.slice(0, 7);
        monthly[month] = (monthly[month] || 0) + 1;
        assert.equal(d.ledger.find((r) => r.label_id === l.id).cents, l.cents);
        if (l.status === 'refunded') {
          assert.equal(l.printable, false);
          assert.equal((await s.read('pdf', { id: l.id })).status, 'label_refunded');
          const refund = d.refunds.find((r) => r.label_id === l.id && r.status === 'approved');
          assert.ok(refund && !/duplicate/i.test(refund.reason));
          assert.equal(l.scans.length, 0);
          if (refund.reason === 'Unused postage credited before carrier acceptance') correctedReasons++;
        } else if (l.printable) {
          const pdf = (await s.read('pdf', { id: l.id })).details;
          assert.equal(pdf.sha256, l.pdf_hash);
        } else assert.equal((await s.read('pdf', { id: l.id })).status, 'print_window_closed');
      }
      senders.push({
        account: d.account_id,
        records: records.length,
        loaded_including_shared_catalog: snapshot.resources.quality.counts.records,
        assets: snapshot.resources.quality.counts.assets,
        data_sha256: crypto.createHash('sha256').update(JSON.stringify(snapshot.data)).digest('hex')
      });
    }
    assert.equal(Object.keys(monthly).length, 24);
    assert.ok(dates.has('2025-01-01') && dates.has('2026-12-31'));
    const total = senders.reduce((n, r) => n + r.records, 0);
    assert.ok(total >= 400 && total <= 650);
    const partial = await load(build('history', 2, '2025-07-01T00:00:00Z'));
    assert.deepEqual(
      partial.data.labels.map((l) => l.tracking_id),
      build('history', 2)
        .data.labels.filter((l) => l.purchased_at < partial.virtual_now)
        .map((l) => l.tracking_id)
    );
    assert.ok(new Set(Object.values(monthly)).size > 1);
    assert.ok(partial.data.labels.every((l) => l.purchased_at < partial.virtual_now));
    const publicDates = {};
    for (const row of require('../postal.cjs').records) {
      const source = (publicDates[row.source_id] ??= new Set());
      const date = row.date || row.effective;
      if (date && date >= '2025-01-01' && date <= '2026-12-31') source.add(date);
    }
    const combined = new Set([...dates, ...Object.values(publicDates).flatMap((set) => [...set])]);
    console.log(
      JSON.stringify(
        {
          passed: true,
          provenance: 'Synthetic sender transactions only. Exclude the shared postal catalog from sender totals.',
          public_calendar: require('../fixtures/postal-holidays.json'),
          distinct_utc_dates: dates.size,
          public_dates_in_window: Object.fromEntries(
            Object.entries(publicDates).map(([id, set]) => [id, { count: set.size, dates: [...set].sort() }])
          ),
          distinct_dates_including_public: combined.size,
          monthly_combined_dates: Object.fromEntries(
            Object.keys(monthlyRecords).sort().map((m) => [m, [...combined].filter((d) => d.startsWith(m)).length])
          ),
          first_date: [...dates].sort()[0],
          last_date: [...dates].sort().at(-1),
          monthly_distinct_dates: Object.fromEntries(
            Object.keys(monthlyRecords)
              .sort()
              .map((month) => [month, [...dates].filter((date) => date.startsWith(month)).length])
          ),
          monthly_purchases: monthly,
          monthly_records: monthlyRecords,
          total,
          senders,
          smoke,
          correctedReasons,
          partial_cutoff_labels: partial.data.labels.length
        },
        null,
        2
      )
    );
  } finally {
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
